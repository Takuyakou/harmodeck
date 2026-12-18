/**
 * v5.1 クイック練習 (コード即応・譜読み): the questions, the judging of one press and the round's numbers. Pure: no
 * sound, no storage, no clock (the caller passes the times). The notes of a reading question are made once from its
 * written pitches, so the staff, the key signature, the sound, the answer MIDI and the hint spelling never disagree.
 */
export type QuickMode='chord'|'read';
export type QuickSecs=30|60|90;
export const QUICK_SECS:readonly QuickSecs[]=[30,60,90];
/** コード即応: 0 基本ミックス, 1 三和音, 2 セブンス. 譜読み: 0 単音, 1 和音, 2 フレーズ. */
export type QuickLevel=0|1|2;
/** 譜表: 0 大譜表, 1 ト音記号, 2 ヘ音記号. */
export type QuickStaff=0|1|2;
export interface ChordPrefs{readonly secs:QuickSecs;readonly level:QuickLevel;readonly playPrompt:boolean}
/** `key`: an index of MAJOR_KEYS, or 12 for 12調ランダム. */
export interface ReadPrefs{readonly secs:QuickSecs;readonly level:QuickLevel;readonly staff:QuickStaff;readonly key:number}
export interface QuickPrefs{readonly chord:ChordPrefs;readonly read:ReadPrefs}
export const DEFAULT_PREFS:QuickPrefs={chord:{secs:60,level:0,playPrompt:false},read:{secs:60,level:2,staff:0,key:0}};
export const RANDOM_KEY=12;

export const MODE_NAME:Record<QuickMode,string>={chord:'コード即応',read:'譜読み'};
export const CHORD_LEVELS=['基本ミックス','三和音','セブンス'] as const;
export const READ_LEVELS=['単音','和音','フレーズ'] as const;
export const STAFF_NAMES=['大譜表','ト音記号','ヘ音記号'] as const;
/** The 12 major keys in the order of the settings grid; FIFTHS is each one's signature (+ sharps, − flats). */
export const MAJOR_KEYS=['C','G','D','A','E','B','F♯','D♭','A♭','E♭','B♭','F'] as const;
export const FIFTHS=[0,1,2,3,4,5,6,-5,-4,-3,-2,-1] as const;
export const keyLabel=(key:number)=>key===RANDOM_KEY?'12調ランダム':`${MAJOR_KEYS[key]} メジャー`;
export const signatureLabel=(key:number)=>key===RANDOM_KEY?'':FIFTHS[key]===0?'調号なし':`${FIFTHS[key]>0?'♯':'♭'} ${Math.abs(FIFTHS[key])}つ`;
export const levelName=(mode:QuickMode,level:QuickLevel)=>(mode==='chord'?CHORD_LEVELS:READ_LEVELS)[level];

// ---- spelling -------------------------------------------------------------------------------------------------
const LETTERS='CDEFGAB';
const LETTER_PC=[0,2,4,5,7,9,11];
/** Letters (0 = C … 6 = B) in the order the signature adds them. */
const SHARP_ORDER=[3,0,4,1,5,2,6],FLAT_ORDER=[6,2,5,1,4,0,3];
/** A diatonic staff step: octave × 7 + letter (C4 = 28). */
export const stepOf=(letter:number,octave:number)=>octave*7+letter;
export function alterIn(step:number,key:number):number{
 const fifths=FIFTHS[key]??0,letter=((step%7)+7)%7;
 if(fifths>0)return SHARP_ORDER.slice(0,fifths).includes(letter)?1:0;
 if(fifths<0)return FLAT_ORDER.slice(0,-fifths).includes(letter)?-1:0;
 return 0;
}
export interface WrittenNote{readonly step:number;readonly alter:number;readonly midi:number;readonly name:string}
export function written(step:number,key:number):WrittenNote{
 const octave=Math.floor(step/7),letter=step-octave*7,alter=alterIn(step,key);
 return {step,alter,midi:(octave+1)*12+LETTER_PC[letter]!+alter,name:`${LETTERS[letter]}${alter>0?'♯':alter<0?'♭':''}${octave}`};
}

// ---- questions --------------------------------------------------------------------------------------------------
const ROOT_NAMES=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const QUALITIES={'':[0,4,7],m:[0,3,7],maj7:[0,4,7,11],m7:[0,3,7,10],'7':[0,4,7,10]} as const;
export type ChordQuality=keyof typeof QUALITIES;
const LEVEL_QUALITIES:readonly (readonly ChordQuality[])[]=[['','m','maj7','m7','7'],['','m'],['maj7','m7','7']];
export interface ChordQuestion{readonly kind:'chord';readonly id:string;readonly label:string;readonly root:number;readonly quality:ChordQuality;
 /** One position: the pitch classes to collect (any octave, any order). */readonly groups:readonly (readonly number[])[]}
export interface ReadPosition{readonly treble:boolean;readonly notes:readonly WrittenNote[]}
export interface ReadQuestion{readonly kind:'read';readonly id:string;readonly label:string;readonly key:number;readonly level:QuickLevel;readonly staff:QuickStaff;
 readonly positions:readonly ReadPosition[];/** Each position's exact MIDI numbers. */readonly groups:readonly (readonly number[])[]}
export type QuickQuestion=ChordQuestion|ReadQuestion;
export type Random=()=>number;
const pick=<T,>(list:readonly T[],random:Random):T=>list[Math.min(list.length-1,Math.floor(random()*list.length))]!;
export const chordRootName=(root:number)=>ROOT_NAMES[((root%12)+12)%12]!;

/** The chord's tones spelled from its root letter (E♭m is E♭ G♭ B♭, not E♭ F♯ B♭), in the order of `groups[0]`. */
export function chordToneNames(q:ChordQuestion):string[]{
 const root=chordRootName(q.root),letter=LETTERS.indexOf(root[0]!);
 return QUALITIES[q.quality].map((interval,i)=>{
  const l=(letter+[0,2,4,6][i]!)%7,pc=(q.root+interval)%12,alter=((pc-LETTER_PC[l]!+18)%12)-6;
  return LETTERS[l]+(alter>0?'♯'.repeat(alter):'♭'.repeat(-alter));
 });
}
export function chordQuestion(level:QuickLevel,random:Random,root=Math.floor(random()*12),quality=pick(LEVEL_QUALITIES[level]!,random)):ChordQuestion{
 const label=chordRootName(root)+quality;
 return {kind:'chord',id:`chord:${label}`,label,root,quality,groups:[QUALITIES[quality].map(i=>(root+i)%12)]};
}

/** Root position around middle C. Do not wrap intervals at the pitch-class boundary. */
export function promptPitches(q:ChordQuestion):number[]{
 const bass=(q.root<6?60:48)+q.root;
 return QUALITIES[q.quality].map(interval=>bass+interval);
}

/** C3 is the lowest step the questions use; treble positions start at C4 (7 steps up). */
const LOW=stepOf(0,3);
const PATTERNS=[[0,2,4,2],[0,1,2,4],[2,1,0,2],[4,2,3,0],[0,1,3,2],[4,3,1,0],[0,3,2,1]];
const CHORD_SHAPES=[[0,2],[0,3],[0,4],[0,2,4]];
/** `steps[i]` are offsets from C3; the ranges keep a position on its own staff (treble 7…15, bass 0…8). */
function inRange(offset:number,treble:boolean){return treble?offset>=7&&offset<=15:offset>=0&&offset<=8;}

export function readQuestion(prefs:Pick<ReadPrefs,'level'|'staff'|'key'>,random:Random,previousKey?:number):ReadQuestion{
 const key=prefs.key===RANDOM_KEY?pick(MAJOR_KEYS.map((_k,i)=>i).filter(i=>i!==previousKey),random):prefs.key;
 const trebleOnly=prefs.staff===1,bassOnly=prefs.staff===2;
 let shape:{treble:boolean;offsets:number[]}[]=[];
 if(prefs.level===2){
  for(let bar=0;bar<2;bar++){
   const treble=trebleOnly||(!bassOnly&&bar===0);
   const base=prefs.staff===0?(bar===0?pick([7,8,9,10],random):pick([0,1,2,3],random)):pick([0,1,2,3],random)+(treble?7:0);
   for(const d of pick(PATTERNS,random))shape.push({treble,offsets:[base+d]});
  }
 }else{
  const treble=trebleOnly||(!bassOnly&&random()>=.5);
  const offsets=prefs.level===1?pick(CHORD_SHAPES,random):[0];
  const base=pick(prefs.level===1?[0,1,2,3]:[0,1,2,3,4,5,6,7],random)+(treble?7:0);
  shape=[{treble,offsets:offsets.map(d=>base+d)}];
 }
 // A key with a signature should be read with it: move the whole question by a step or more until one note is affected.
 const touches=(dx:number)=>shape.some(p=>p.offsets.some(o=>alterIn(LOW+o+dx,key)!==0));
 if(key!==0&&!touches(0)){
  const dx=[-1,1,-2,2,-3,3].find(d=>shape.every(p=>p.offsets.every(o=>inRange(o+d,p.treble)))&&touches(d));
  if(dx!==undefined)shape=shape.map(p=>({...p,offsets:p.offsets.map(o=>o+dx)}));
 }
 const positions=shape.map(p=>({treble:p.treble,notes:p.offsets.map(o=>written(LOW+o,key))}));
 const label=`${MAJOR_KEYS[key]} ${positions.map(p=>p.notes.map(n=>n.name).join('·')).join(' ')}`;
 return {kind:'read',id:`read:${prefs.staff}:${label}`,label,key,level:prefs.level,staff:prefs.staff,positions,groups:positions.map(p=>p.notes.map(n=>n.midi))};
}

export function newQuestion(mode:QuickMode,prefs:QuickPrefs,random:Random,previous?:QuickQuestion):QuickQuestion{
 for(let tries=0;;tries++){
  const q=mode==='chord'?chordQuestion(prefs.chord.level,random):readQuestion(prefs.read,random,previous?.kind==='read'?previous.key:undefined);
  // The same question never comes twice in a row (a fixed random gives up after a few tries rather than spin).
  if(q.id!==previous?.id||tries>8)return q;
 }
}

// ---- judging one press -----------------------------------------------------------------------------------------
export interface Attempt{
 /** The position being played (a phrase goes left to right). */readonly index:number;
 /** What of the position is held right now (pitch classes for a chord, MIDI numbers for reading). */readonly seen:readonly number[];
 readonly errors:number;
 /** The wrong note of the last press, for the × mark (cleared by the next right press). */readonly wrong?:number;
 readonly done:boolean;
}
export const freshAttempt=():Attempt=>({index:0,seen:[],errors:0,done:false});
export const idFor=(q:QuickQuestion,midi:number)=>q.kind==='chord'?((midi%12)+12)%12:midi;
export type PressResult='hit'|'wrong'|'position'|'done'|'ignored';
/**
 * One note-on. A chord takes any octave, order and doubling: the pitch classes are collected once each, and the
 * question is right when every one is there. Reading takes the written MIDI number (the octave counts). A note that
 * does not belong is a miss: the position starts again (what was already solved stays solved).
 */
export function press(q:QuickQuestion,attempt:Attempt,midi:number):{attempt:Attempt;result:PressResult}{
 if(attempt.done)return {attempt,result:'ignored'};
 const group=q.groups[attempt.index]!,id=idFor(q,midi);
 if(!group.includes(id))return {attempt:{...attempt,seen:[],errors:attempt.errors+1,wrong:midi},result:'wrong'};
 const seen=attempt.seen.includes(id)?attempt.seen:[...attempt.seen,id];
 if(seen.length<group.length)return {attempt:{...attempt,seen,wrong:undefined},result:'hit'};
 if(attempt.index+1<q.groups.length)return {attempt:{...attempt,index:attempt.index+1,seen:[],wrong:undefined},result:'position'};
 return {attempt:{...attempt,seen,wrong:undefined,done:true},result:'done'};
}

// ---- the round ---------------------------------------------------------------------------------------------------
export interface QuickLog{readonly q:QuickQuestion;readonly ms:number;readonly skipped:boolean;readonly errors:number;readonly hint:boolean;readonly unfinished?:boolean}
/** One first-try hit per question, even for a phrase or a chord. Speed never changes accuracy. */
export function firstTryStats(logs: readonly QuickLog[]) {
  let total = 0, clean = 0, streak = 0, longest = 0;
  for (const log of logs) {
    if (log.unfinished) continue;
    total++;
    if (log.skipped || log.errors || log.hint) {
      streak = 0;
    } else {
      clean++;
      longest = Math.max(longest, ++streak);
    }
  }
  const rate = total ? Math.floor(100 * clean / total) : undefined;
  const record = total < 5 || rate === undefined ? undefined :
    rate === 100 ? 'PERFECT' : rate >= 90 ? 'GOLD' : rate >= 80 ? 'SILVER' : undefined;
  return { total, clean, streak, longest, rate, record };
}

/** v3's suggested times: a chord 2.4 s, a reading position 1.4 s. Over it is still right; it only suggests a review. */
export const SLOW_MS:Record<QuickMode,number>={chord:2400,read:1400};
export const isWeak=(log:QuickLog)=>log.skipped||log.errors>0||log.hint||Boolean(log.unfinished)||log.ms>log.q.groups.length*SLOW_MS[log.q.kind];
/** 平均反応 (a question) / 平均／音 (a phrase position): the right answers' time over their positions. Passes are left out. */
export function averageMs(logs:readonly QuickLog[]):number|undefined{
 const done=logs.filter(l=>!l.skipped&&!l.unfinished);
 const positions=done.reduce((n,l)=>n+l.q.groups.length,0);
 return positions?done.reduce((n,l)=>n+l.ms,0)/positions:undefined;
}
export const formatSeconds=(ms:number|undefined)=>ms===undefined?'—':(ms/1000).toFixed(2);
export const formatClock=(ms:number)=>{const s=Math.max(0,Math.ceil(ms/1000));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
/** The review candidates of a round: one per question (its latest log), passes and unfinished first, then the slowest. */
export function reviewCandidates(logs:readonly QuickLog[]):QuickLog[]{
 const byId=new Map<string,QuickLog>();
 for(const log of logs)if(isWeak(log))byId.set(log.q.id,log);
 return [...byId.values()].sort((a,b)=>Number(b.skipped||Boolean(b.unfinished))-Number(a.skipped||Boolean(a.unfinished))||b.ms-a.ms);
}
export const reviewReason=(log:QuickLog)=>log.unfinished?'途中':log.skipped?'パス':log.errors?'弾き直し':log.hint?'ヒント使用':'迷った';
/** A weak question comes back after two other questions (`at` is the count it may be asked from). */
export interface Due{readonly at:number;readonly q:QuickQuestion}
export function takeDue(due:readonly Due[],count:number,current?:QuickQuestion):{q?:QuickQuestion;due:Due[]}{
 const index=due.findIndex(d=>d.at<=count&&d.q.id!==current?.id);
 if(index<0)return {due:[...due]};
 return {q:due[index]!.q,due:due.filter((_d,i)=>i!==index)};
}
/** 自己ベスト: per mode, time, question kind and (reading) staff and key. */
export function bestKey(mode:QuickMode,prefs:QuickPrefs):string{
 const p=mode==='chord'?prefs.chord:prefs.read;
 return mode==='chord'?`chord/${p.secs}/${p.level}`:`read/${p.secs}/${p.level}/${prefs.read.staff}/${prefs.read.key}`;
}
/** Only a normal round that ran to its time without a hint counts (not ended early, not a review). */
export const countsForBest=(round:{full:boolean;review:boolean;logs:readonly QuickLog[]})=>round.full&&!round.review&&!round.logs.some(l=>l.hint);
