import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useStore} from 'zustand';
import {CircleCheck,Lightbulb,Pause,Piano,Play,RotateCcw,SkipForward,SlidersHorizontal,Square,Volume2,X} from 'lucide-react';
import {Modal} from '../../../components/Modal';
import {Presence} from '../../../components/motion/Presence';
import {isBackgroundKeyBlocked} from '../../../components/ui/backgroundKeys';
import {usePreviewSound} from '../../../components/PreviewSoundProvider';
import {playbackController} from '../../../audio/playbackController';
import {liveMidiService} from '../../../liveMidi/liveMidiService';
import {defaultLiveMidiStore} from '../../../liveMidi/defaultLiveMidiStore';
import {heldNotes} from '../../../domain/liveMidi';
import {name as noteName} from '../../../features/song-practice/Engraving';
import {DojoBackButton} from '../DojoBackButton';
import {DojoSleeve} from '../dojoHomeArt';
import {HOME_BACK_LABEL} from '../dojoNav';
import {QuickKeyboard,pcKeyNote} from './QuickKeyboard';
import {QuickSettingsDialog} from './QuickSettingsDialog';
import {ReadingStaff} from './ReadingStaff';
import {quickStore} from './quickPrefs';
import {firstTryStats,promptPitches,chordToneNames,MAJOR_KEYS,MODE_NAME,STAFF_NAMES,averageMs,bestKey,chordRootName,countsForBest,formatClock,formatSeconds,freshAttempt,isWeak,keyLabel,levelName,newQuestion,press,RANDOM_KEY,reviewCandidates,reviewReason,signatureLabel,takeDue,type Attempt,type Due,type QuickLog,type QuickMode,type QuickPrefs,type QuickQuestion} from './quickModel';
import './quick.css';

const PROMPT_ID='chord-dojo:quick:prompt';
function stopPrompt(){
 if(playbackController.getState().source?.id===PROMPT_ID)playbackController.stop();
}

/** A round in the clock of the round itself (paused time never counts). */
interface Round{
 readonly review?:readonly QuickQuestion[];
 readonly count:number;readonly correct:number;readonly logs:readonly QuickLog[];readonly due:readonly Due[];
 readonly q:QuickQuestion;readonly attempt:Attempt;readonly hint:boolean;
 /** The round's run time when this question was shown. */readonly qAt:number;
 /** Run time before `since`; `since` is the wall clock it runs from, undefined while paused. */readonly ran:number;readonly since?:number;
 readonly pausedBy?:'user'|'dialog'|'hidden';
 /** After an answer: the run time the next question comes at. */readonly lock?:{readonly until:number;readonly success:boolean;readonly ms:number};
}
interface Finished{readonly logs:readonly QuickLog[];readonly correct:number;readonly full:boolean;readonly review:boolean;readonly best?:number;readonly newBest:boolean;readonly key:string;readonly prefs:QuickPrefs}
const runTime=(r:Round,now:number)=>r.ran+(r.since===undefined?0:now-r.since);
const LOCK_OK=400,LOCK_PASS=700;
const PC_BASE=60;

function ChordName({q}:{q:Extract<QuickQuestion,{kind:'chord'}>}){
 const root=chordRootName(q.root);
 return <span className="dojo-quick-chord" aria-label={q.label}>{root[0]}{root[1]?<span className="dojo-quick-acc">{root[1]}</span>:null}{q.quality.replace('7','')}{q.quality.includes('7')?<sup>7</sup>:null}</span>;
}

const isMilestone = (count: number) => count === 3 || (count > 0 && count % 5 === 0);

function QuickStreak({ count }: { count: number }) {
 const milestone = isMilestone(count);
 return <div className="dojo-quick-streak" data-hot={count >= 5 || undefined}>
  <span>連続</span>
  <b key={count} data-testid="quick-streak" data-hit={count > 0 || undefined} data-burst={milestone || undefined}>
   {count}
   {milestone && <svg viewBox="-30 -30 60 60" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => <path key={i} d={i%2 ? 'M0 -19v-5' : 'M0 -18v-10'} transform={`rotate(${36*i})`}/>)}
   </svg>}
  </b>
  <span className="dojo-quick-level" aria-hidden="true">
   {[1,2,3,4,5].map(n => <i key={n} data-lit={count >= n || undefined} style={{height: 4+n*3}}/>)}
  </span>
 </div>;
}

export function QuickPracticeView({mode,onBack}:{readonly mode:QuickMode;readonly onBack:()=>void}){
 const prefs=useStore(quickStore,s=>s.prefs),best=useStore(quickStore,s=>s.best);
 const {sound}=usePreviewSound();
 const [phase,setPhase]=useState<'ready'|'run'|'result'>('ready');
 const [round,setRound]=useState<Round>();
 const [finished,setFinished]=useState<Finished>();
 const [,setNow]=useState(0);
 const [base,setBase]=useState(PC_BASE);
 const [keysShown,setKeysShown]=useState(mode==='chord');
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [helpOpen,setHelpOpen]=useState(false);
 const [pcHeld,setPcHeld]=useState<ReadonlySet<number>>(new Set());
 const liveNotes=useStore(defaultLiveMidiStore,s=>s.notes);
 const roundRef=useRef(round);roundRef.current=round;
 const phaseRef=useRef(phase);phaseRef.current=phase;
 const prefsRef=useRef(prefs);prefsRef.current=prefs;
 const cfg=mode==='chord'?prefs.chord:prefs.read;
 const key=bestKey(mode,prefs);
 const reading=mode==='read';

 /** The one writer of the round: updates the ref at once, so two presses in one frame see each other. */
 const update=useCallback((next:(r:Round)=>Round|undefined)=>{const r=roundRef.current;if(!r)return;const v=next(r);roundRef.current=v;setRound(v);},[]);

 // Only the two question transitions play a cue. Resuming or re-rendering is silent.
 const playPrompt=useCallback((q:QuickQuestion)=>{
  if(q.kind!=='chord'||!prefsRef.current.chord.playPrompt)return;
  const notes=promptPitches(q).map(pitch=>({pitch,startBeat:0,durationBeats:1,velocity:90}));
  void playbackController.play({kind:'practice',id:PROMPT_ID},{type:'notes',notes,bpm:120,sound}).catch(()=>undefined);
 },[sound]);

 const sounding=useRef(new Set<number>());
 const sound_=useCallback((midi:number)=>{
  sounding.current.add(midi);
  void playbackController.play({kind:'practice',id:'chord-dojo:quick:key'},{type:'notes',notes:[...sounding.current].map(pitch=>({pitch,startBeat:0,durationBeats:2,velocity:90})),bpm:120,sound}).catch(()=>undefined);
 },[sound]);
 const release=useCallback((midi:number)=>{sounding.current.delete(midi);setPcHeld(h=>{if(!h.has(midi))return h;const n=new Set(h);n.delete(midi);return n;});},[]);

 const finish=useCallback((full:boolean)=>{
  const r=roundRef.current;if(!r)return;
  const p=prefsRef.current,review=Boolean(r.review);
  const started=r.attempt.index>0||r.attempt.seen.length>0||r.attempt.errors>0||r.hint;
  const logs=!r.lock&&started?[...r.logs,{q:r.q,ms:runTime(r,performance.now())-r.qAt,skipped:true,errors:r.attempt.errors,hint:r.hint,unfinished:true}]:r.logs;
  const k=bestKey(mode,p),newBest=countsForBest({full,review,logs})&&quickStore.getState().recordBest(k,r.correct);
  roundRef.current=undefined;setRound(undefined);
  setFinished({logs,correct:r.correct,full,review,newBest,key:k,prefs:p,best:quickStore.getState().best[k]});
  setPhase('result');playbackController.stop();
 },[mode]);

 const begin=useCallback((review?:readonly QuickQuestion[])=>{
  if(phaseRef.current==='run')return; // a held Space or a second press never starts twice
  const now=performance.now();
  const q=review?.[0]??newQuestion(mode,prefsRef.current,Math.random);
  const r:Round={review,count:0,correct:0,logs:[],due:[],q,attempt:freshAttempt(),hint:false,qAt:0,ran:0,since:now};
  roundRef.current=r;phaseRef.current='run';setRound(r);setFinished(undefined);setPhase('run');setKeysShown(mode==='chord');
  playPrompt(q);
 },[mode,playPrompt]);

 const complete=useCallback((success:boolean)=>{update(r=>{
  if(r.lock||r.pausedBy)return r;
  const at=runTime(r,performance.now()),ms=at-r.qAt;
  const log:QuickLog={q:r.q,ms,skipped:!success,errors:r.attempt.errors,hint:r.hint};
  const due=isWeak(log)&&!r.review?[...r.due,{at:r.count+3,q:r.q}]:r.due;
  return {...r,logs:[...r.logs,log],correct:r.correct+(success?1:0),due,lock:{until:at+(success?LOCK_OK:LOCK_PASS),success,ms}};
 });},[update]);

 const onNote=useCallback((midi:number,fromMidi:boolean)=>{
  if(settingsOpen||helpOpen)return;
  const r=roundRef.current;
  if(phaseRef.current==='run'&&r?.pausedBy)return;
  if(fromMidi)stopPrompt();
  if(!fromMidi)sound_(midi); // a MIDI key already sounds through the Dojo's own input monitor
  if(phaseRef.current!=='run'||!r||r.lock)return;
  const {attempt,result}=press(r.q,r.attempt,midi);
  if(result==='ignored')return;
  update(x=>({...x,attempt}));
  if(result==='done')complete(true);
 },[settingsOpen,helpOpen,sound_,update,complete]);
 const onNoteRef=useRef(onNote);onNoteRef.current=onNote;

 // MIDI: only note-ons that arrive after the start count; a key held from before is not a new press.
 useEffect(()=>liveMidiService.subscribeBatches(batch=>{for(const e of batch.events){const status=e.status&240;if(status===144&&e.data2>0)onNoteRef.current(e.data1,true);}}),[]);

 const pause=useCallback((by:'user'|'dialog'|'hidden')=>{
  stopPrompt();
  update(r=>r.pausedBy?r:{...r,ran:runTime(r,performance.now()),since:undefined,pausedBy:by});
 },[update]);
 const resume=useCallback(()=>update(r=>r.pausedBy?{...r,since:performance.now(),pausedBy:undefined}:r),[update]);
 const hint=useCallback(()=>update(r=>r.lock||r.pausedBy?r:{...r,hint:true}),[update]);
 const skip=useCallback(()=>complete(false),[complete]);

 // The clock: time up, and the next question after the short answer mark.
 useEffect(()=>{if(phase!=='run')return;const timer=window.setInterval(()=>{
  const r=roundRef.current;if(!r||r.pausedBy)return;
  const now=performance.now(),at=runTime(r,now);
  if(!r.review&&at>=cfg.secs*1000){finish(true);return;}
  if(r.lock&&at>=r.lock.until){
   const count=r.count+1;
   if(r.review&&count>=r.review.length){finish(true);return;}
   let q:QuickQuestion,due=[...r.due];
   if(r.review)q=r.review[count]!;
   else{const taken=takeDue(due,count,r.q);due=taken.due;q=taken.q??newQuestion(mode,prefsRef.current,Math.random,r.q);}
   update(()=>({...r,count,due,q,attempt:freshAttempt(),hint:false,qAt:at,lock:undefined}));
   playPrompt(q);
  }
  setNow(now);
 },50);return()=>window.clearInterval(timer);},[phase,cfg.secs,finish,mode,update,playPrompt]);

 // Hidden window: the round stops (and stays stopped until 再開).
 useEffect(()=>{const onHide=()=>{if(document.hidden&&phaseRef.current==='run')pause('hidden');};document.addEventListener('visibilitychange',onHide);return()=>document.removeEventListener('visibilitychange',onHide);},[pause]);
 // Leaving the screen: no key or sound stays behind (the MIDI connection itself is kept).
 useEffect(()=>()=>{const source=playbackController.getState().source;if(source?.id==='chord-dojo:quick:key'||source?.id===PROMPT_ID)playbackController.stop();},[]);

 const openSettings=()=>{if(phaseRef.current==='run')pause('dialog');setSettingsOpen(true);};
 const closeSettings=()=>{setSettingsOpen(false);if(roundRef.current?.pausedBy==='dialog')resume();};
 const saveSettings:Parameters<typeof QuickSettingsDialog>[0]['onSave']=(m,next)=>{
  quickStore.getState().setPrefs(m,next);
  if(phaseRef.current==='run'){roundRef.current=undefined;setRound(undefined);phaseRef.current='ready';setPhase('ready');playbackController.stop();}
 };

 useEffect(()=>{const down=(e:KeyboardEvent)=>{
  if(isBackgroundKeyBlocked(e)||e.ctrlKey||e.metaKey||e.altKey)return;
  const target=e.target instanceof HTMLElement?e.target:undefined;
  if(target?.closest('input,select,textarea,[contenteditable=true]'))return;
  // A focused control keeps its own Space, Enter and arrows.
  const onControl=Boolean(target?.closest('button,a,summary,[role=radio],[role=button],[role=tab]'));
  const r=roundRef.current,p=phaseRef.current;
  if(e.key==='?'){e.preventDefault();setHelpOpen(true);return;}
  if(e.key===' '||e.key==='Escape'){
   if(e.key===' '&&onControl)return;
   if(e.repeat){e.preventDefault();return;}
   e.preventDefault();
   if(p==='ready'&&e.key===' ')begin();
   else if(p==='run'&&r){if(!r.pausedBy)pause('user');else if(e.key===' ')resume();}
   else if(e.key==='Escape')onBack();
   return;
  }
  if((e.key==='ArrowUp'||e.key==='ArrowRight')&&!onControl&&p==='run'){e.preventDefault();if(!e.repeat)(e.key==='ArrowUp'?hint:skip)();return;}
  const k=e.key.toLowerCase();
  if(k==='z'||k==='x'){if(!e.repeat)setBase(b=>Math.max(36,Math.min(72,b+(k==='z'?-12:12))));return;}
  const midi=pcKeyNote(k,base);
  if(midi===undefined||p==='result')return;
  e.preventDefault();
  if(e.repeat)return; // a held key is one press
  setPcHeld(h=>new Set(h).add(midi));onNoteRef.current(midi,false);
 };const up=(e:KeyboardEvent)=>{const midi=pcKeyNote(e.key,base);if(midi!==undefined)release(midi);};
 window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};},[base,begin,hint,skip,pause,resume,onBack,release]);

 const now=performance.now();
 const at=round?runTime(round,now):0;
 const remaining=round?.review?undefined:Math.max(0,cfg.secs*1000-at);
 const progress=round?.review?(round.count+1)/round.review.length:(remaining??cfg.secs*1000)/(cfg.secs*1000);
 const q=round?.q;
 const group=q?.groups[round!.attempt.index];
 const logs = round?.logs ?? finished?.logs;
 const stats = useMemo(() => firstTryStats(logs ?? []), [logs]);
 const rate = stats.rate === undefined ? '—' : `${stats.rate}%`;
 const streak = round?.attempt.errors || round?.hint ? 0 : stats.streak;
 const held=new Set([...heldNotes(liveNotes),...pcHeld]);
 const hintNotes=round?.hint&&q&&group?(q.kind==='chord'?group.map(pc=>base+((pc-base%12+12)%12)):group):[];
 const hintNames=round?.hint&&q&&group?(q.kind==='chord'?chordToneNames(q):(q.positions[round.attempt.index]?.notes.map(n=>n.name)??[])):[];
 const avg=averageMs(round?.logs??[]);
 const phraseUnit=reading&&(round?.q.kind==='read'?round.q.level===2:prefs.read.level===2);
 const avgLabel=phraseUnit?'平均 / 音':'平均反応';
 const conditions=mode==='chord'?`${levelName('chord',prefs.chord.level)}\u3000·\u300012キー`:`${levelName('read',prefs.read.level)}\u3000·\u3000${STAFF_NAMES[prefs.read.staff]}`;
 const showKeys=phase!=='run'||keysShown||(mode==='chord'&&Boolean(round?.hint));
 const status=(()=>{
  if(!round||!q||!group)return '';
  if(round.pausedBy)return round.pausedBy==='hidden'?'画面を離れたので止めました。Space で再開':'一時停止中です。Space で再開';
  if(round.lock)return round.lock.success?`正解\u3000${formatSeconds(round.lock.ms)} 秒`:`パス\u3000${(q.kind==='chord'?chordToneNames(q):q.positions[round.attempt.index]!.notes.map(n=>n.name)).join(' · ')}`;
  if(round.attempt.wrong!==undefined)return `もう一度\u3000${noteName(round.attempt.wrong)}`;
  if(round.hint)return hintNames.join('\u3000');
  if(q.kind==='chord')return round.attempt.seen.length?`あと ${group.length-round.attempt.seen.length} 音`:'転回形・オクターブ自由';
  return q.positions.length>1?`左から順に弾く\u3000${round.attempt.index+1} / ${q.positions.length}`:group.length===1?'譜面と同じ高さで弾く':'同じ高さで和音を弾く';
 })();
 const statusKind=round?.lock?.success?'good':round?.attempt.wrong!==undefined&&!round.lock?'oops':undefined;

 const head=<div className="dojo-quick-bar">
  <DojoBackButton label={HOME_BACK_LABEL} onBack={onBack}/>
  <span className="dojo-quick-bar-sep" aria-hidden="true"/>
  <DojoSleeve mark="" jacket={mode==='chord'?'flash':'reading'}/>
  <h1>{MODE_NAME[mode]}</h1>
  <span className="dojo-quick-sub">{round?.review?'苦手な問題':conditions}</span>
  {phase==='run'&&round?<span className="dojo-quick-bar-end">
   <button type="button" data-testid="quick-pause" onClick={()=>round.pausedBy?resume():pause('user')}>{round.pausedBy?<><Play size={15} aria-hidden="true"/>再開</>:<><Pause size={15} aria-hidden="true"/>一時停止</>}</button>
   <button type="button" data-testid="quick-finish" onClick={()=>finish(false)}><Square size={14} aria-hidden="true"/>終了</button>
  </span>:null}
 </div>;

 const settings=<QuickSettingsDialog open={settingsOpen} mode={mode} prefs={prefs} running={phase==='run'} onSave={saveSettings} onClose={closeSettings}/>;
 const help=<Presence show={helpOpen} exitMs={120}>{presence=><Modal ariaLabel="操作方法" onClose={()=>setHelpOpen(false)} panelClassName="dojo-quick-settings p-5" layerClassName="z-[60]" presence={presence.state} onPresenceTransitionEnd={presence.onTransitionEnd}>
  <div className="dojo-quick-settings-head"><h2>操作方法</h2><button type="button" className="dojo-quick-icon" aria-label="閉じる" onClick={()=>setHelpOpen(false)}><X size={16} aria-hidden="true"/></button></div>
  <dl className="dojo-quick-help">
   <dt><kbd>A</kbd>〜<kbd>K</kbd></dt><dd>白鍵（<kbd>A</kbd> = {noteName(base)}）。<kbd>W</kbd> <kbd>E</kbd> <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> は黒鍵</dd>
   <dt><kbd>Z</kbd> <kbd>X</kbd></dt><dd>音域を1オクターブ下げる／上げる</dd>
   <dt><kbd>Space</kbd></dt><dd>練習開始。練習中は一時停止と再開</dd>
   <dt><kbd>Esc</kbd></dt><dd>一時停止。開始前と結果では Chord Dojo に戻る</dd>
   <dt><kbd>↑</kbd></dt><dd>ヒント（自己ベストの対象外になります）</dd>
   <dt><kbd>→</kbd></dt><dd>パス</dd>
   <dt>レコード</dt><dd>時間いっぱい挑戦し、5問以上で一発正解率が80%以上ならシルバー、90%以上でゴールド、100%でパーフェクト。復習は対象外です。</dd>
   <dt>一発正解率</dt><dd>ミスやヒントなしで弾けた割合です。パスは含め、途中の問題は除きます。</dd>
  </dl>
 </Modal>}</Presence>;
 const footnote=<div className="dojo-quick-foot"><span>{showKeys?'鍵盤をクリック\u3000·\u3000':''}PC の <kbd>A</kbd> = {noteName(base)}{'\u3000'}<kbd>Z</kbd> <kbd>X</kbd> 音域切替{'\u3000·\u3000'}</span><button type="button" className="dojo-quick-link" data-testid="quick-help" onClick={()=>setHelpOpen(true)}><kbd>?</kbd> 操作方法</button></div>;
 const keyboard=showKeys?<QuickKeyboard base={base} held={held} hint={hintNotes} wrong={round?.attempt.wrong} onPress={m=>{setPcHeld(h=>new Set(h).add(m));onNote(m,false);}} onRelease={release}/>:null;
 const disc=<div className="dojo-quick-record" aria-hidden={phase!=='run'||undefined}>
  <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="94" className="dojo-quick-vinyl"/>{Array.from({length:14},(_,i)=><circle key={i} r={51+i*3} cx="100" cy="100" className="dojo-quick-groove"/>)}<circle cx="100" cy="100" r="48" className="dojo-quick-label"/>
   <circle cx="100" cy="100" r="97" className="dojo-quick-ring" pathLength={100} strokeDasharray="100" strokeDashoffset={100-progress*100} transform="rotate(-90 100 100)"/></svg>
  <div className="dojo-quick-clock"><small>{round?.review?'復習':'残り'}</small><b data-testid="quick-remaining">{round?.review?`${round.count+1} / ${round.review.length}`:formatClock(remaining??cfg.secs*1000)}</b></div>
 </div>;

 if(phase==='result'&&finished){
  const candidates=reviewCandidates(finished.logs),done=finished.logs.filter(l=>!l.skipped&&!l.unfinished);
  const unit=finished.logs.some(l=>l.q.kind==='read'&&l.q.level===2)?'平均 / 音':'平均反応';
  const average=averageMs(finished.logs);
  const record = finished.full && !finished.review ? stats.record : undefined;
  return <section className="dojo dojo-quick" data-testid="quick-practice" data-dojo-screen="quick" data-quick-mode={mode} data-quick-phase="result">
   {head}
   <div className="dojo-quick-result" data-testid="quick-result">
    <div className="dojo-quick-result-head"><DojoSleeve mark="" jacket={mode==='chord'?'flash':'reading'}/><div>
     <p className="dojo-quick-overline">{MODE_NAME[mode]}{'\u3000/\u3000'}{finished.review?'苦手な問題':`${cfg.secs} 秒\u3000·\u3000${conditions}${reading&&finished.prefs.read.key!==RANDOM_KEY?`\u3000·\u3000${keyLabel(finished.prefs.read.key)}`:''}`}</p>
     <h2>{finished.review?'復習の結果':finished.full?'今回の記録':'ここまでの記録'}</h2></div>
     {(record || finished.newBest) && <div className="dojo-quick-award" data-record={record} data-testid="quick-award">
      <i aria-hidden="true"/><div><b>{record ? `${record} RECORD` : 'NEW BEST'}</b>
      <span>{finished.newBest ? '自己ベスト更新' : `一発正解 ${stats.clean} / ${stats.total}`}</span></div>
     </div>}
    </div>
    <dl className="dojo-quick-score">
     <div><dt>正解</dt><dd><b data-testid="quick-result-correct">{finished.correct}</b> 問</dd></div>
     <div><dt>一発正解率</dt><dd><b data-testid="quick-result-rate">{rate}</b></dd></div>
     <div><dt>最大連続</dt><dd><b data-testid="quick-result-streak">{stats.longest}</b> 問</dd></div>
     <div><dt>{unit}</dt><dd><b data-testid="quick-result-average">{formatSeconds(average)}</b>{average===undefined?'':' 秒'}</dd></div>
     <div><dt>パス</dt><dd><b data-testid="quick-result-skipped">{finished.logs.length-done.length-finished.logs.filter(l=>l.unfinished).length}</b> 問</dd></div>
     <div><dt>自己ベスト</dt><dd><b data-testid="quick-result-best">{finished.review||!finished.best?'—':finished.best}</b>{finished.review||!finished.best?'':' 問'}</dd></div>
    </dl>
    {candidates.length?<>
     <div className="dojo-quick-review-head"><h3>もう一度弾きたい{mode==='chord'?'コード':'問題'}</h3><small>選んで1問ずつ復習</small></div>
     <div className="dojo-quick-review-list">{candidates.slice(0,3).map(l=><button key={l.q.id} type="button" className="dojo-quick-review" data-testid="quick-review-item" onClick={()=>{setPhase('ready');phaseRef.current='ready';begin([l.q]);}}>
      <RotateCcw size={15} aria-hidden="true"/>{l.q.kind==='read'?<><b>{MAJOR_KEYS[l.q.key]}</b><ReadingStaff q={l.q} mini label={`${l.q.label} の譜面`}/></>:<b>{l.q.label}</b>}
      <em>{reviewReason(l)}</em><small>{l.skipped||l.unfinished?'—':`${formatSeconds(l.ms)} 秒`}</small></button>)}</div>
    </>:<h3 className="dojo-quick-review-head">{finished.correct?'迷った問題はありません':'次は1問から始めましょう'}</h3>}
    <p className="dojo-quick-result-note" data-testid="quick-result-note">{finished.review?'復習に時間制限はありません。記録には残りません。':!countsForBest(finished)?'途中終了やヒントを使った回は自己ベストに含めません。':finished.newBest?'この条件で自己ベストを更新しました。':'同じ出題条件での記録です。'}</p>
    <div className="dojo-quick-actions">
     <button type="button" className="dojo-quick-link" onClick={onBack}>Chord Dojo に戻る</button>
     {candidates.length?<button type="button" data-testid="quick-review-all" onClick={()=>{setPhase('ready');phaseRef.current='ready';begin(candidates.map(l=>l.q));}}>この{candidates.length}問を復習</button>:null}
     <button type="button" className="dojo-quick-primary" data-testid="quick-again" onClick={()=>{setFinished(undefined);setPhase('ready');}}><Play size={15} aria-hidden="true"/>もう一度</button>
    </div>
   </div>
   {settings}{help}
  </section>;
 }

 return <section className="dojo dojo-quick" data-testid="quick-practice" data-dojo-screen="quick" data-quick-mode={mode} data-quick-phase={phase} data-paused={round?.pausedBy?'true':undefined}>
  {head}
  <div className="dojo-quick-stats">
   {reading&&phase==='run'?<div><span>{round?.review?'進み具合':'残り'}</span><b>{round?.review?`${round.count+1} / ${round.review.length}`:formatClock(remaining??0)}</b></div>:null}
   <div><span>正解</span><b data-testid="quick-correct">{round?round.correct:'—'}</b></div>
   {round && <>
    <div className="dojo-quick-rate"><span>一発正解率</span><b data-testid="quick-rate">{rate}</b></div>
    <QuickStreak count={streak}/>
   </>}
   <div><span>{avgLabel}</span><b data-testid="quick-average">{round?formatSeconds(avg):'—'}{round&&avg!==undefined?<small> 秒</small>:null}</b></div>
   <span className="dojo-quick-push"/>
   {reading&&q?.kind==='read'?<span className="dojo-quick-keybadge" data-testid="quick-current-key">{keyLabel(q.key)}</span>:null}
   <button type="button" className="dojo-quick-link" data-testid="quick-options" onClick={openSettings}><SlidersHorizontal size={15} aria-hidden="true"/>出題設定</button>
  </div>
  <div className="dojo-quick-timebar" aria-hidden="true"><i style={{transform:`scaleX(${phase==='run'?progress:1})`}}/></div>

  {phase==='ready'?<div className="dojo-quick-face">
   {disc}
   <div className="dojo-quick-standby" data-testid="quick-ready">
    <h2>{MODE_NAME[mode]}</h2>
    <p>{conditions}{'\u3000·\u3000'}{cfg.secs} 秒</p>
    <button type="button" className="dojo-quick-begin" data-testid="quick-begin" onClick={()=>begin()}><Play size={18} aria-hidden="true"/>練習開始<kbd>Space</kbd></button>
   </div>
   <div className="dojo-quick-side">
    {reading?<><h3>キー</h3><p data-testid="quick-ready-key"><b>{keyLabel(prefs.read.key)}</b><small>{signatureLabel(prefs.read.key)}</small></p></>
     :<><h3>出題例</h3><p>{['C\u3000Cm\u3000Cmaj7\u3000Cm7\u3000C7','C\u3000Cm','Cmaj7\u3000Cm7\u3000C7'][prefs.chord.level]}</p></>}
    <div className="dojo-quick-best"><span>自己ベスト</span><b data-testid="quick-ready-best">{best[key]?`${best[key]} 問`:'—'}</b></div>
   </div>
  </div>:null}

  {phase==='run'&&q&&round?(q.kind==='chord'?<div className="dojo-quick-face" data-locked={round.lock?'true':undefined}>
   {disc}
   <div className="dojo-quick-question" data-testid="quick-question" data-question={q.id} data-answer={JSON.stringify(q.groups)} key={`${round.count}:${q.id}`}>
    <p className="dojo-quick-overline">{round.review?'もう一度':`第 ${round.count+1} 問`}</p>
    <ChordName q={q}/>
    <div className="dojo-quick-dots" aria-label={`${round.attempt.seen.length} / ${group!.length} 音`}>{group!.map((_pc,i)=><i key={i} data-ok={i<round.attempt.seen.length||undefined}/>)}</div>
   </div>
   <div className="dojo-quick-side"><h3>直近のコード</h3>
    {[0,1,2].map(i=>{const item=round.logs[round.logs.length-1-i];return <div key={i} className="dojo-quick-log">{item?<><b>{item.q.label}</b><em>{item.skipped?'パス':`${formatSeconds(item.ms)} 秒`}</em></>:<><span>—</span><em>—</em></>}</div>;})}
   </div>
  </div>:<div className="dojo-quick-board" data-testid="quick-question" data-question={q.id} data-answer={JSON.stringify(q.groups)} data-locked={round.lock?'true':undefined}>
   <ReadingStaff q={q} index={round.attempt.index} done={Boolean(round.lock)} held={round.attempt.seen} wrong={round.attempt.wrong!==undefined}/>
  </div>):null}

  {phase==='run'&&round?<div className="dojo-quick-assist">
   <p className="dojo-quick-status" role="status" data-testid="quick-status" data-kind={statusKind}>{statusKind==='good'?<CircleCheck size={18} aria-hidden="true"/>:statusKind==='oops'?<X size={18} aria-hidden="true"/>:null}{status}
    {statusKind==='good' && !round.pausedBy && isMilestone(streak) &&
     <strong className="dojo-quick-combo">✦ {streak}連続！</strong>}
   </p>
   <button type="button" data-testid="quick-hint" disabled={Boolean(round.pausedBy)} onClick={hint}><Lightbulb size={15} aria-hidden="true"/>ヒント<kbd>↑</kbd></button>
   <button type="button" data-testid="quick-skip" disabled={Boolean(round.pausedBy||round.lock)} onClick={skip}><SkipForward size={15} aria-hidden="true"/>パス<kbd>→</kbd></button>
   <button type="button" data-testid="quick-keys" aria-pressed={keysShown} onClick={()=>setKeysShown(v=>!v)}><Piano size={15} aria-hidden="true"/>画面鍵盤</button>
  </div>:<div className="dojo-quick-assist"><p className="dojo-quick-status"><Volume2 size={16} aria-hidden="true"/>鍵盤で音を確かめられます</p><span className="dojo-quick-muted">{reading?'オクターブまで合わせて弾く':'転回形・オクターブ自由'}</span></div>}
  {keyboard}
  {footnote}
  {settings}{help}
 </section>;
}
