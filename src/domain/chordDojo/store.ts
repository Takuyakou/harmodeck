import {lessonSchema,lessonPolicySchema,lessonTargetSchema} from './lessonModel';
import {masterSchema,withCells,type Attempt,type CellKey,type MasterRange} from '../master251/model';
import {DEFAULT_POLICY,recordAttempt} from '../master251/policy';
import {masterProgressForRange,selectedMasterRange,withMasterRangeProgress} from '../master251/register';
import {z} from 'zod';
import type {PracticeStorage,PracticeStoredDocument} from '../../features/bass-practice/infra/repository/practiceRepository';
import {createRuntimePracticeStorage} from './storage';
export const dateKey=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const afterDays=(at:string,n:number)=>{const d=new Date(at);d.setDate(d.getDate()+n);return d.toISOString();};
const note=z.number().int().min(0).max(127),pc=z.number().int().min(0).max(11),id=z.string().min(1).max(256);
const attempt=z.object({at:z.string().datetime(),ok:z.boolean(),sec:z.number().finite().nonnegative().optional(),self:z.boolean().optional(),key:pc.optional(),independent:z.boolean().optional()}).strict();
const keyRecord=z.object({lastSec:z.number().finite().nonnegative().optional(),bestSec:z.number().finite().nonnegative().optional(),lastAt:z.string().datetime(),self:z.boolean().optional()}).strict();
export const itemSchema=z.object({state:z.enum(['new','provisional','passed','twelve-keys']),wanted:z.boolean().optional(),provisionalAt:z.string().datetime().optional(),passedAt:z.string().datetime().optional(),nextCheckAt:z.string().datetime().optional(),recent:z.array(attempt).max(20),keys:z.record(z.string(),keyRecord).default({})}).strict();
const occurrence=z.object({progressionId:id,chordId:id,ideaId:id.optional(),source:z.enum(['saved','source-midi','custom']),harmony:z.object({root:pc,quality:id,bass:pc.optional(),symbol:z.string().max(64)}).strict(),seenAt:z.string().datetime()}).strict();
export const taskSchema=z.object({kind:z.enum(['shape','voicing','progression','composition']),key:id,review:z.boolean(),quality:id.optional(),preset:z.enum(['basic','skeleton','spread','upper-triad']).optional(),bass:z.enum(['self','external']).optional(),roots:z.array(pc).min(1).max(12),range:z.object({startBar:z.number().int().positive(),endBar:z.number().int().positive()}).strict().optional(),seconds:z.number().positive()}).strict();
const session=z.object({taskIndex:z.number().int().nonnegative(),stage:z.enum(['composition','see','recall','memorize','tempo']),keyIndex:z.number().int().nonnegative(),chordIndex:z.number().int().nonnegative(),answerSeen:z.boolean(),hints:z.array(z.number().int().nonnegative()),tempoResults:z.array(z.boolean()),retryRange:z.array(z.number().int().nonnegative()).optional()}).strict();
const taskResult=z.object({taskIndex:z.number().int().nonnegative(),attempts:z.number().int().nonnegative(),matches:z.number().int().nonnegative(),selfChecks:z.number().int().nonnegative(),answerChecks:z.number().int().nonnegative(),completed:z.boolean(),skipped:z.boolean(),lastStage:z.enum(['composition','see','recall','memorize','tempo']),lastResult:z.boolean().optional(),lastAt:z.string().datetime()}).strict();
export const storeSchema=z.object({master251:masterSchema.optional(),app:z.literal('loopvault-chord-dojo'),fileVersion:z.literal(4),version:z.literal(1),revision:z.number().int().positive(),startedAt:z.string().datetime(),knownQualities:z.record(z.string(),z.object({at:z.string().datetime(),lastRecallAt:z.string().datetime().optional(),nextRecallAt:z.string().datetime(),recallStep:z.union([z.literal(0),z.literal(1),z.literal(2)])}).strict()),shapes:z.record(z.string(),itemSchema).refine(r=>Object.keys(r).every(k=>k.startsWith('preset:')||k.startsWith('personal:'))),voicings:z.record(z.string(),itemSchema.extend({notes:z.array(note).min(1).max(128),occurrences:z.array(occurrence).max(10000)})),progressions:z.record(z.string(),itemSchema.extend({missingSince:z.string().datetime().optional()})),reviewJournal:z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),keys:z.array(id).max(1000)}).strict().optional(),today:z.object({taskResults:z.array(taskResult).max(10000).optional(),lesson:lessonSchema.optional(),planningSkips:z.array(z.object({unit:z.string().max(256),reason:z.string().max(512)}).strict()).optional(),legacyTargets:z.array(lessonTargetSchema).optional(),legacyResumeTask:z.number().int().nonnegative().optional(),legacyOriginalTasks:z.array(taskSchema).optional(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),tasks:z.array(taskSchema),cursor:session,finished:z.boolean(),added:z.array(id),matched:z.number().int().nonnegative(),startedAt:z.string().datetime().optional()}).strict().optional(),settings:z.object({lessonPolicy:lessonPolicySchema.optional(),reviewDays:z.tuple([z.number().int().positive(),z.number().int().positive()]),progBpm:z.number().min(30).max(240),settleMs:z.number().min(0).max(1000),hintSec:z.number().positive(),degrees:z.boolean()}).strict()}).strict();
export type ItemRecord=z.infer<typeof itemSchema>;
export type DojoStore=z.infer<typeof storeSchema>;
export type Task=z.infer<typeof taskSchema>;
export type Occurrence=z.infer<typeof occurrence>;
export const emptyItem=():ItemRecord=>({state:'new',keys:{},recent:[]});
export function emptyStore(now=new Date()):DojoStore{return {app:'loopvault-chord-dojo',fileVersion:4,version:1,revision:1,startedAt:now.toISOString(),knownQualities:{},shapes:{},voicings:{},progressions:{},settings:{reviewDays:[14,30],progBpm:70,settleMs:60,hintSec:5,degrees:false}};}
export type MasterRecordWrite =
 | {readonly kind:'range';readonly range:MasterRange}
 | {readonly kind:'attempt';readonly range:MasterRange;readonly cell:CellKey;readonly attempt:Attempt;readonly mode:'learn'|'recall'|'tempo';readonly reviewDays:number};

export class MasterRecordConflict extends Error {
 constructor(message:string,readonly authoritative?:DojoStore){super(message);}
}
export class StaleDojoSnapshot extends Error {
 constructor(readonly restartRequired:boolean){super('練習記録が別の画面で更新されました。');}
}

export class DojoRepository {
 private current?:PracticeStoredDocument;
 private recoveryPending=false;
 // When Master safely reads through an external update, the next old Dojo
 // snapshot may not borrow the new CAS token to replace the rest of the file.
 private minimumDojoRevision=0;
 constructor(private readonly storage:PracticeStorage & {readLegacy?:()=>Promise<PracticeStoredDocument|undefined>},private readonly prepare?:(contents:string)=>Promise<string>){}
 async load():Promise<{file:DojoStore;recovered:boolean}>{
  const raw=await this.storage.readCommitted();this.current=raw;
  if(raw){
   let version:unknown;try{version=JSON.parse(raw.contents)?.fileVersion;}catch{/* inspect backups */}
   if(typeof version==='number'&&version>4)throw new Error('この練習記録は新しい版で保存されています。対応するアプリで開いてください。');
   this.recoveryPending=true;
   const prepared=await this.prepare?.(raw.contents)??raw.contents;
   const result=storeSchema.safeParse((()=>{try{return JSON.parse(prepared);}catch{return undefined;}})());
   if(result.success){const saved=prepared===raw.contents?parseDojoStore(prepared):await this.persist(result.data);this.recoveryPending=false;return {file:saved,recovered:false};}
   // Legacy fileVersion upgrade uses the established parser, not the extension migration.
   if(prepared===raw.contents){let file:DojoStore|undefined;try{file=parseDojoStore(prepared);}catch{/* inspect backups */}if(file){this.recoveryPending=false;return {file,recovered:false};}}
  }
  this.recoveryPending=true;
  const [backups,artifacts]=await Promise.all([this.storage.listBackups(),this.storage.listRecoveryArtifacts()]);
  if(!raw&&!backups.length&&!artifacts.length){const legacy=await this.storage.readLegacy?.();if(legacy){const file=parseDojoStore(legacy.contents);const saved=await this.persist(file);this.recoveryPending=false;return {file:saved,recovered:false};}this.recoveryPending=false;return {file:emptyStore(),recovered:false};}
  this.recoveryPending=true;
  for(const b of backups){
   let file:DojoStore;
   const backup=await this.storage.readBackup(b.name);
   const prepared=await this.prepare?.(backup.contents)??backup.contents;
   try{file=parseDojoStore(prepared);}catch{continue;}
   // A failed restore is an I/O failure, not a reason to try an older record or initialize empty.
   if(raw)await this.storage.quarantineCommitted(new Date().toISOString().replace(/[-:]/g,'').replace('T','-').slice(0,15),raw.token);
   this.current=undefined;
   const saved=await this.persist(file);this.recoveryPending=false;return {file:saved,recovered:true};
  }
  throw new Error('練習記録を読めません。元の記録を保持しています。バックアップを確認してください。');
 }
 async save(file:DojoStore):Promise<DojoStore>{
  if(this.recoveryPending)throw new Error('練習記録の復旧が完了していません。読み込みをもう一度お試しください。');
  if(file.revision<this.minimumDojoRevision)throw new StaleDojoSnapshot(!Number.isFinite(this.minimumDojoRevision));
  return this.persist(file);
 }
 /** Read authoritative bytes before the targeted transaction. A failed post-commit read can be retried with the
  * same attempt: the committed signature is recognized without appending a second one. Other cells and settings
  * come from the latest valid file, and commit still checks that file's revision/content token. */
 async writeMaster(change:MasterRecordWrite):Promise<{file:DojoStore;reloaded:boolean}>{
  if(this.recoveryPending)throw new Error('練習記録の復旧が完了していません。');
  const anchor=this.current,committed=await this.storage.readCommitted();
  if(!committed&&anchor)throw new MasterRecordConflict('保存済みの記録が見つかりません。');
  const file=committed?parseDojoStore(committed.contents):emptyStore();
  const master=withCells(file.master251);
  const external=committed?.token!==anchor?.token;
  const accept=(latest:DojoStore,document:PracticeStoredDocument|undefined,reloaded:boolean)=>{
   this.current=document;
   if(reloaded){
    // Ordinary peer commits use increasing revisions. Unexpected same-or-lower
    // revisions need a reload, since the revision alone no longer proves a fresh snapshot.
    const floor=latest.revision<=(anchor?.revision??0)?Number.POSITIVE_INFINITY:latest.revision;
    this.minimumDojoRevision=Math.max(this.minimumDojoRevision,floor);
   }
   return {file:latest,reloaded};
  };
  const conflict=(message:string)=>{
   // Adopt these known bytes only alongside the write floor and updated UI snapshot.
   if(external)accept(file,committed,true);
   throw new MasterRecordConflict(message,external?file:undefined);
  };
  const write=async(next:DojoStore, verify?:(latest:DojoStore)=>boolean)=>{
   try {
    this.current=committed;
    const saved=await this.persist(next);
    const document=this.current;
    if(!document)throw new Error('保存後の練習記録を読み込めません。');
    const latest=parseDojoStore(document.contents);
    if(verify&&!verify(latest))throw new Error('保存した回を確認できません。');
    return accept(latest,document,external||latest.revision!==saved.revision);
   } catch (error) {
    // If actual commit/readback was ambiguous, the previous CAS anchor must
    // remain in place. A targeted retry can inspect the canonical signature;
    // a stale ordinary save must not be allowed to use the optimistic new token.
    this.current=anchor;
    throw error;
   }
  };
  if(change.kind==='range'){
   return selectedMasterRange(master)===change.range?accept(file,committed,external)
    :write({...file,master251:{...master,selectedRange:change.range}},latest=>selectedMasterRange(latest.master251)===change.range);
  }
  const progress=masterProgressForRange(master,change.range);
  const cell=progress.cells[change.cell];
  if(!cell)return conflict('練習したキーが見つかりません。');
  const {attempt,mode,reviewDays}=change;
  const usedHint=attempt.usedHint||mode==='learn';
  const matches=(entry:Attempt)=>entry.at===attempt.at&&entry.ok===attempt.ok&&entry.usedHint===usedHint&&entry.bpm===attempt.bpm&&entry.recallSec===attempt.recallSec;
  const prior=cell.recent.find(entry=>entry.at===attempt.at);
  if(prior){
   if(matches(prior))return accept(file,committed,external);
   return conflict('別の記録と重なりました。');
  }
  // An old retry may outlive the bounded history; do not risk adding it after this cell advances.
  if(cell.lastAt&&Date.parse(cell.lastAt)>=Date.parse(attempt.at))return conflict('このキーの記録が更新されました。');
  const next=recordAttempt(cell,attempt,mode,{...DEFAULT_POLICY,reviewDays});
  const updated=withMasterRangeProgress(master,change.range,{...progress,cells:{...progress.cells,[change.cell]:next},lastSessionAt:attempt.at});
  return write({...file,master251:{...updated,selectedRange:selectedMasterRange(master)}},latest=>{
   const latestCell=masterProgressForRange(withCells(latest.master251),change.range).cells[change.cell];
   return latestCell?.recent.some(matches)===true;
  });
 }
 private async persist(file:DojoStore):Promise<DojoStore>{
  const next=storeSchema.parse({...file,revision:(this.current?.revision??0)+1});const contents=JSON.stringify(next,null,2)+'\n';
  await this.storage.commit(contents,new Date().toISOString().replace(/[-:]/g,'').replace('T','-').slice(0,15),this.current?.revision,this.current?.token);
  this.current=await this.storage.readCommitted();return next;
 }
}
let repository:DojoRepository|undefined;
export const runtimeRepository=()=>repository??=new DojoRepository(createRuntimePracticeStorage(),async contents=>{if(!contents.includes('"laps"'))return contents;const m=await import('./originalRecords');return m.migrateOriginalLaps(contents,m.runtimeOriginalRepository());});

export function parseDojoStore(contents:string):DojoStore {const parsed=JSON.parse(contents);return storeSchema.parse(parsed?.fileVersion===1||parsed?.fileVersion===2||parsed?.fileVersion===3?{...parsed,fileVersion:4}:parsed);}
