import {useEffect,useId,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import {Music2,SkipBack} from 'lucide-react';
import type {VaultProgression} from '../../domain/chordDojo/collect';
import type {Task} from '../../domain/chordDojo/store';
import {describeBlockMemo} from '../captureLabels';
import {progressionInRange} from '../../domain/chordDojo/recordScope';
import {pickerHarmonyOfLabels} from '../../domain/progressionVoicingPractice';
import {displayKey} from '../../domain/displayLabels';
import {displayChordLabel} from '../../ui/chordText';
import {PlayIcon,SearchIcon,StopIcon} from '../../components/icons';
import {BarRangeRoll,MenuTabs,ProgressionJacket,RowChords,type BarRange} from '../../components/progression-menu/ProgressionMenuParts';
import {CardHeading} from './PracticeFrame';
import {savedDojoPreview,useDojoListAudition} from './dojoListAudition';

/** v5.1: the state words are the product's own records (まだ・仮の合格・合格・12キー習得); the tabs only filter by them. */
interface Props {
 progressions:VaultProgression[];
 stateLabel:(key:string)=>string;
 themeBusy:boolean;
 onPractice:(task:Task)=>void;
 onTheme:(task:Task)=>void;
 /** The chosen progression, kept by the screen so a return from practice shows the same one. */
 selectedKey?:string;
 onSelect?:(key:string)=>void;
 onOpenDeck?:()=>void;
 showDegrees?:boolean;
}

const titleOf=(p:VaultProgression)=>p.songTitle||p.displayName?.trim()||p.name;
const boundsOf=(p:VaultProgression)=>({from:p.range?.startBar??1,to:p.range?.endBar??Math.max(1,...p.chordBars)});

export function SavedProgressionList(props:Props){
 const audition=useDojoListAudition();
 const [query,setQuery]=useState('');
 const [state,setState]=useState('all');
 const [localKey,setLocalKey]=useState<string>();
 const states=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const p of props.progressions){const label=props.stateLabel(p.key);counts.set(label,(counts.get(label)??0)+1);}
  return counts;
 },[props]);
 const shown=props.progressions.filter(p=>{
  if(state!=='all'&&props.stateLabel(p.key)!==state)return false;
  const q=query.trim().toLowerCase();
  if(!q)return true;
  return [titleOf(p),p.savedSectionName??'',...p.chords.map(c=>c.chord.label)].some(text=>text.toLowerCase().includes(q));
 });
 const chosenKey=props.selectedKey??localKey;
 const chosen=shown.find(p=>p.key===chosenKey)??shown[0];
 const select=(key:string)=>{setLocalKey(key);props.onSelect?.(key);};
 const rows=useRef(new Map<string,HTMLElement>());
 const onListKey=(event:KeyboardEvent<HTMLDivElement>)=>{
  if(event.defaultPrevented||(event.key!=='ArrowDown'&&event.key!=='ArrowUp'))return;
  if((event.target as HTMLElement).closest('input,select,textarea'))return;
  event.preventDefault();
  const index=Math.max(0,shown.findIndex(p=>p.key===chosen?.key));
  const next=shown[Math.max(0,Math.min(shown.length-1,index+(event.key==='ArrowDown'?1:-1)))];
  if(!next)return;
  select(next.key);
  rows.current.get(next.key)?.querySelector<HTMLElement>('.dojo-saved-title button')?.focus({preventScroll:false});
 };
 const tabs=[{value:'all',label:'すべて',count:props.progressions.length},
  ...['まだ','仮の合格','合格','12キー習得'].filter(label=>states.has(label)).map(label=>({value:label,label,count:states.get(label)!}))];
 return <div className="lv-pm lv-pm-dojo lv-pm-screen dojo-saved-menu">
  <section className="lv-pm-library" aria-label="自分の進行の一覧">
   <div className="lv-pm-tools">
    <label className="lv-pm-search"><SearchIcon size={16} aria-hidden="true"/><span className="sr-only">自分の進行を検索</span>
     <input type="search" value={query} placeholder="タイトル、区間、コードで検索" autoComplete="off" onChange={e=>setQuery(e.target.value)}/></label>
    {/* One more action (登録した音) may sit beside 「Deck を開く」. */}
    <div className="dojo-saved-actions">{props.onOpenDeck?<button type="button" className="lv-pm-tool" onClick={props.onOpenDeck}><Music2 size={16} aria-hidden="true"/>Deck を開く</button>:null}</div>
   </div>
   <div className="lv-pm-tabline"><MenuTabs label="練習状況で絞り込む" value={state} tabs={tabs} onChange={setState} testId="dojo-saved-tabs"/></div>
   {audition.failed?<p role="status">試聴を再生できませんでした。</p>:null}
   <div className="dojo-list dojo-saved-list lv-pm-rows" role="list" aria-label="自分の進行" onKeyDown={onListKey}>
    {shown.map(p=><SavedProgressionRow key={p.key} progression={p} state={props.stateLabel(p.key)} selected={p.key===chosen?.key}
     showDegrees={props.showDegrees} listening={audition.isActive(p.key)} onListen={()=>audition.play(p.key,savedDojoPreview(p))}
     onSelect={()=>select(p.key)} refCallback={el=>{if(el)rows.current.set(p.key,el);else rows.current.delete(p.key);}}/>)}
    {!shown.length?<p className="dojo-muted" role="status">条件に合う進行はありません。</p>:null}
   </div>
   <div className="lv-pm-foot"><span role="status">{shown.length===props.progressions.length?`${shown.length} 件`:`${shown.length} / ${props.progressions.length} 件`}</span></div>
  </section>
  {chosen?<SavedProgressionDetail key={chosen.key} progression={chosen} state={props.stateLabel(chosen.key)} themeBusy={props.themeBusy}
   showDegrees={props.showDegrees} listening={audition.isActive(chosen.key)}
   onListen={(notes,restart)=>{if(restart)audition.stop();audition.play(chosen.key,notes);}}
   onPractice={props.onPractice} onTheme={props.onTheme}/>:<aside className="lv-pm-detail"/>}
 </div>;
}

function rolesOf(p:VaultProgression){
 try{return pickerHarmonyOfLabels(p.chords[0]?.keyContext,p.chords.map(c=>c.chord.label)).chordRoles;}catch{return undefined;}
}
function factsOf(p:VaultProgression){
 const {from,to}=boundsOf(p);
 const key=p.chords[0]?.keyContext;
 return [key?displayChordLabel(displayKey(key)||key):undefined,`${to-from+1}小節`].filter(Boolean).join(' ・ ');
}

function secondarySectionName(label:string|undefined,title:string,from:number,to:number){
 const name=label?.trim();
 if(!name||name===title)return undefined;
 const duplicateRange=(value:string)=>{
  const normalized=value.replace(/\s/g,'').replace(/[～–-]/g,'〜');
  return [`${from}〜${to}小節`,`保存内${from}〜${to}小節`,`${to-from+1}小節`,`全${to-from+1}小節`].includes(normalized);
 };
 if(duplicateRange(name))return undefined;
 const trailing=name.match(/^(.*?)[（(]([^（）()]+)[）)]$/);
 const section=trailing&&duplicateRange(trailing[2])?trailing[1].trim():name;
 return section&&section!==title?section:undefined;
}

function SavedProgressionRow({progression:p,state,selected,showDegrees,listening,onListen,onSelect,refCallback}:{progression:VaultProgression;state:string;selected:boolean;showDegrees?:boolean;listening:boolean;onListen:()=>void;onSelect:()=>void;refCallback:(el:HTMLElement|null)=>void}){
 const {from,to}=boundsOf(p);
 const title=titleOf(p);
 const sectionName=secondarySectionName(p.savedSectionName,title,from,to);
 const roles=useMemo(()=>rolesOf(p),[p]);
 return <div ref={refCallback} role="listitem" className="dojo-card dojo-saved-card lv-pm-row" data-selected={selected||undefined} aria-current={selected||undefined} onClick={onSelect}>
  <ProgressionJacket seed={p.blockId} playing={listening}>
   <button type="button" className="lv-pm-listen" aria-label={`${p.displayName??p.name}を試聴`} aria-pressed={listening}
    onClick={e=>{e.stopPropagation();onListen();}}>{listening?<StopIcon size={16} aria-hidden="true"/>:<PlayIcon size={16} aria-hidden="true"/>}<span className="sr-only">{listening?'止める':'試聴'}</span></button>
  </ProgressionJacket>
  <div className="lv-pm-name">
   {/* v5.1: the name chooses the row; practice starts from the detail's main button. */}
   <CardHeading className="dojo-saved-title" name={title} label={title} focusKey={`choose:${p.key}`} onPress={onSelect}/>
   <p className="dojo-saved-size lv-pm-name-facts">{sectionName?<><span className="dojo-saved-section">{sectionName}</span>{' ・ '}</>:null}全{to-from+1}小節{p.chords[0]?.keyContext?<span>{` ・ ${factsOf(p).split(' ・ ')[0]}`}</span>:null}</p>
  </div>
  <RowChords labels={p.chords.map(c=>c.chord.label)} roles={roles} degrees={showDegrees?p.chords.map(c=>c.degree):undefined}/>
  <p className="dojo-saved-state lv-pm-end"><span className="sr-only">練習状況：</span><span className="dojo-badge">{state}</span></p>
 </div>;
}

type PreviewNotes=ReturnType<typeof savedDojoPreview>;
function SavedProgressionDetail({progression:p,state,themeBusy,showDegrees,listening,onListen,onPractice,onTheme}:{progression:VaultProgression;state:string;themeBusy:boolean;showDegrees?:boolean;listening:boolean;onListen:(notes:PreviewNotes,restart:boolean)=>void;onPractice:(task:Task)=>void;onTheme:(task:Task)=>void}){
 const id=useId();
 const {from,to}=boundsOf(p);
 const title=titleOf(p);
 const sectionName=secondarySectionName(p.savedSectionName,title,from,to);
 const total=to-from+1;
 const [start,setStart]=useState(String(from)),[end,setEnd]=useState(String(to));
 useEffect(()=>{setStart(String(from));setEnd(String(to));},[from,to]);
 const a=Number(start),b=Number(end);
 const reason=!start||!end||!Number.isInteger(a)||!Number.isInteger(b)?'開始・終了小節を整数で入力してください。':a<from||b>to||a>to||b<from?`${from}〜${to}小節の範囲で指定してください。`:a>b?'開始小節は終了小節以下にしてください。':!progressionInRange(p,{startBar:a,endBar:b}).length?'この区間には練習できるコードがありません。':undefined;
 const whole=!reason&&a===from&&b===to;
 const range:BarRange|undefined=!reason?{start:a,end:b}:undefined;
 const task:Task={kind:'progression',key:p.key,review:false,roots:[0],seconds:120};
 const themeReason=themeBusy?'今日のレッスンを終了すると選べます。':undefined;
 const setRange=(next:BarRange)=>{setStart(String(next.start));setEnd(String(next.end));};
 const lengths=[2,4].filter(n=>n<total);
 const pickLength=(n:number)=>{const s=range?range.start:from;const first=Math.min(s,to-n+1);setRange({start:first,end:first+n-1});};
 const chordsOfBar=(bar:number)=>p.chords.filter((_,i)=>p.chordBars[i]===bar).map(c=>c.chord.label);
 const notes=useMemo(()=>{
  const all=savedDojoPreview(p);
  if(!range||whole)return all;
  // Preview beats count from the saved start (保存内 bar 1).
  const beats=p.beatsPerBar??4,lo=(range.start-1)*beats,hi=range.end*beats;
  return all.filter(n=>n.startBeat>=lo&&n.startBeat<hi).map(n=>({...n,startBeat:n.startBeat-lo}));
 },[p,range?.start,range?.end,whole]);
 const cards=p.chords.map((c,i)=>({chord:c,bar:p.chordBars[i]}));
 return <aside className="lv-pm-detail dojo-saved-detail" aria-label={`${title}の詳細`} data-testid="dojo-saved-detail">
  <div className="lv-pm-detail-head">
   <ProgressionJacket seed={p.blockId} playing={listening} size="detail"/>
   <div className="lv-pm-detail-info">
    <p className="lv-pm-kicker"><span className="lv-pm-kicker-text">自分の進行 ・ {state}</span></p>
    <h2 className="lv-pm-title">{title}</h2>
    <p className="lv-pm-facts">{sectionName?`${sectionName} ・ `:''}{factsOf(p)}</p>
   </div>
  </div>
  <div className="lv-pm-eyebrow"><span>練習範囲 <b>{range?(whole?`全${total}小節`:`${range.start}〜${range.end} 小節`):'—'}</b></span><span>小節をドラッグで選択</span></div>
  <div className="dojo-saved-cards">{cards.map(({chord,bar},i)=><span key={i} className="dojo-saved-chord" data-inside={!range||(bar>=range.start&&bar<=range.end)||undefined}>
   {showDegrees&&chord.degree?<small>{chord.degree}</small>:null}<b>{displayChordLabel(chord.chord.label)}</b></span>)}</div>
  <BarRangeRoll first={from} bars={total} range={range} chordsOfBar={chordsOfBar} onChange={setRange} label="練習する小節（ドラッグで範囲）" testId="dojo-saved-roll"/>
  <div className="lv-pm-pair">
   <button type="button" aria-pressed={listening} aria-label={listening?'選んだ範囲の再生を停止':'選んだ範囲を再生'} disabled={!notes.length} onClick={()=>onListen(notes,false)}>
    {listening?<StopIcon size={16} aria-hidden="true"/>:<PlayIcon size={16} aria-hidden="true"/>}{listening?'停止':'再生'}</button>
   <button type="button" disabled={!notes.length} onClick={()=>onListen(notes,true)}><SkipBack size={16} aria-hidden="true"/>先頭から</button>
  </div>
  <div className="dojo-section-picker dojo-saved-range" data-testid={`section-picker:${p.key}`}>
   <label><span className="sr-only">開始小節</span><input type="number" min={from} max={to} step="1" value={start} aria-invalid={Boolean(reason)} aria-describedby={reason?`${id}-reason`:undefined} onChange={e=>setStart(e.target.value)} autoComplete="off"/></label>
   <span aria-hidden="true">〜</span>
   <label><span className="sr-only">終了小節</span><input type="number" min={from} max={to} step="1" value={end} aria-invalid={Boolean(reason)} aria-describedby={reason?`${id}-reason`:undefined} onChange={e=>setEnd(e.target.value)} autoComplete="off"/></label>
   <div className="dojo-saved-lengths" role="group" aria-label="長さ">
    {lengths.map(n=><button key={n} type="button" aria-pressed={!!range&&!whole&&range.end-range.start+1===n} onClick={()=>pickLength(n)}>{n}小節</button>)}
    <button type="button" aria-pressed={whole} onClick={()=>setRange({start:from,end:to})}>全体</button>
   </div>
  </div>
  {reason?<p id={`${id}-reason`} className="dojo-saved-reason" role="status">{reason}</p>:null}
  {whole
   ?<button type="button" className="lv-pm-main-action dojo-card-primary" data-focus-key={`practice:${p.key}`} aria-label="全体を練習する" onClick={()=>onPractice(task)}>全体を練習する</button>
   :<button type="button" className="lv-pm-main-action" data-testid={`section-practice:${p.key}`} data-focus-key={`practice:${p.key}`} disabled={Boolean(reason)||themeBusy}
     onClick={()=>onPractice({...task,range:{startBar:a,endBar:b}})}>{reason?'範囲を確かめてください':`${a}〜${b}小節を練習する`}</button>}
  {themeReason&&!whole?<p className="dojo-muted">{themeReason}</p>:null}
  <div className="dojo-saved-theme">
   <button type="button" disabled={themeBusy} aria-describedby={`${id}-theme`} onClick={()=>onTheme(task)}>今日のテーマにする</button>
   <small id={`${id}-theme`}>{themeReason?`${themeReason} `:''}テーマでは保存内の先頭から最大8小節を使います。時間予算や今日の確認枠によって選ばれない場合があります。</small>
  </div>
  <dl className="lv-pm-notes dojo-saved-details">
   <div><dt>進行名</dt><dd>{p.displayName??p.name}</dd></div>
   <div><dt>保存した進行</dt><dd>全{total}小節（保存内{from}〜{to}小節）</dd></div>
   {p.sourceBarRange?<div><dt>{p.sourceIsMidi?'元MIDI':'元の座標'}</dt><dd>{p.sourceBarRange.startBar}〜{p.sourceBarRange.endBar}小節</dd></div>:null}
   {p.memo?<div><dt>保存メモ</dt><dd>{describeBlockMemo(p.memo)}</dd></div>:null}
  </dl>
 </aside>;
}
