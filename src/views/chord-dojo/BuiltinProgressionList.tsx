import {Presence} from '../../components/motion/Presence';
import {Select} from '../../components/ui';
import {displayChordLabel} from '../../ui/chordText';
import {useStore} from 'zustand';
import {originalLapStore} from '../../domain/chordDojo/originalRecords';
import { usePanelChange } from '../../components/motion/usePanelChange';
import { useSlidingPick } from '../../components/motion/useSlidingPick';
import {useEffect,useId,useMemo,useRef,useState,type Dispatch,type KeyboardEvent as ReactKeyboardEvent,type SetStateAction} from 'react';
import {BUILTINS,BUILTIN_GROUPS,buildBuiltin,builtinDisplayName,keyLabel,type BuiltinGroup} from '../../domain/chordDojo/builtins';
import {NAMES} from '../../domain/chordDojo/recipes';
import type {ItemRecord,Task} from '../../domain/chordDojo/store';
import {candidateKeys,choosesOwnKey,isLong,pickKey} from '../../domain/chordDojo/longProgression';
import {DojoBackButton} from './DojoBackButton';
import {DojoKeyGrid} from './DojoKeyGrid';
import {HOME_BACK_LABEL} from './dojoNav';
import {dojoRecentStore} from './dojoRecent';
import {CardHeading,DojoHelp,FnDegrees,FnLegend} from './PracticeFrame';
import {JAZZ_PROGRESSIONS_GROUP_NAME,JAZZ_PROGRESSIONS_ITEMS} from '../../domain/chordDojo/jazzProgressions';
import {JazzProgressionGroup} from './JazzProgressionGroup';
import {KeysStudioCover} from './KeysStudioArt';
import {DojoRowAudition} from './DojoRowAudition';
import {originalAuditionPlan} from './dojoAuditionNotes';
import {useDojoListAudition} from './dojoListAudition';
import './dojoCollectionShelf.css';
import {ORIGINAL_GROUP_NAME,ORIGINAL_IDS,ORIGINAL_KEYS,buildOriginal,originalTitle,originalTonicOf,pickOriginalShift,totalLaps} from '../../domain/chordDojo/originalPractice';

const LIST_HELP='カードを押すと、上で選んだキーで ① から始まります。「ランダム」をオンにすると、ランダムキーの練習になります（毎回キーが変わります。Original Practice・Jazz Progressions も、それぞれのランダムキーで始まります）。長い進行（8小節以上）は、カードの中でキーを選びます（ランダムはありません）。「…」の「今日のテーマにする」も、上で選んだキーを使います。';

export type BuiltinShelfCategory=BuiltinGroup|'original'|'jazz-progressions';
export interface BuiltinShelfChoices {
 ownKeys:Record<string,number>;
 originalShifts:Record<string,number>;
 jazzVersions:Record<string,string>;
}
const shelfCategories:readonly {id:BuiltinShelfCategory;label:string;count:number}[]=[
 ...BUILTIN_GROUPS.map(g=>({id:g.group,label:g.name,count:g.ids.length})),
 {id:'original',label:ORIGINAL_GROUP_NAME,count:ORIGINAL_IDS.length},
 {id:'jazz-progressions',label:JAZZ_PROGRESSIONS_GROUP_NAME,count:JAZZ_PROGRESSIONS_ITEMS.length},
];

/** P22-01 §3-1-3: 「…」 with one item; Esc and a press outside close it, and neither reaches the card or the list. */
function CardMenu({disabled,onTheme}:{disabled:boolean;onTheme:()=>void}){
 const [open,setOpen]=useState(false),wrap=useRef<HTMLSpanElement>(null),toggle=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!open)return undefined;
  const key=(e:KeyboardEvent)=>{if(e.key!=='Escape')return;e.preventDefault();e.stopPropagation();setOpen(false);toggle.current?.focus();};
  const down=(e:PointerEvent)=>{if(!wrap.current?.contains(e.target as Node))setOpen(false);};
  window.addEventListener('keydown',key,true);window.addEventListener('pointerdown',down,true);
  return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('pointerdown',down,true);};
 },[open]);
 return <span className="dojo-card-menu" ref={wrap}>
  <button type="button" ref={toggle} className="dojo-card-menu-button" aria-label="そのほかの操作" aria-haspopup="menu" aria-expanded={open} data-testid="dojo-card-more" onClick={()=>setOpen(o=>!o)}>…</button>
  <Presence show={open} exitMs={120}>{presence=>(
   <span role="menu" aria-hidden={!open||undefined} className="dojo-card-menu-list lv-motion-pop" data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd}>
    <button type="button" role="menuitem" className="dojo-builtin-theme" disabled={!open||disabled} onClick={()=>{setOpen(false);toggle.current?.focus();onTheme();}}>今日のテーマにする</button>
   </span>
  )}</Presence>
 </span>;
}

/**
 * P12.3 §4: the standard progressions, grouped. P22-01 §3: pressing a card starts its practice — the list's key, or the
 * random key while 「ランダム」 is on; 「今日のテーマにする」 is in the card's 「…」.
 * P12.4-03: a long progression (8 bars or more) has no random-key practice; it chooses its own key from its
 * candidates (six for the jazz forms), with 「おまかせ」 picking one that has no record yet.
 */
export function BuiltinProgressionList({root,onRoot,random,onRandom,stateLabel,recordOf,keyLimit,themeDisabled,onBack,onPractice,onEndless,onOriginal,onJazz,onTheme,jumpTo,category,onCategory,choices,onChoices}:{
 root:number;onRoot:(root:number)=>void;
 /** P22-01 §3-1-2: the random switch (only while the list is open; never saved). */
 random:boolean;onRandom:(random:boolean)=>void;
 /** The record badge of a progression ("まだ" / "仮の合格" …). */
 stateLabel:(task:Task)=>string;
 /** The record, for the keys that have been played. */
 recordOf:(task:Task)=>ItemRecord|undefined;keyLimit:number;
 themeDisabled:boolean;
 onBack:()=>void;onPractice:(task:Task)=>void;onEndless:(builtinId:string)=>void;
 /** Original Practice: the progression and the shift (semitones from E♭, −6…+5). */
 onOriginal:(id:string,shift:number)=>void;
 /** Jazz Progressions: the progression, and whether to begin with the random key. */
 onJazz:(id:string,random:boolean)=>void;onTheme:(task:Task)=>void;
 /** Direct home shortcuts are still dedicated views of the same authentic catalogues. */
 jumpTo?:'original'|'jazz-progressions';
 category:BuiltinShelfCategory;onCategory:(category:BuiltinShelfCategory)=>void;
 /** Preserve per-card key/version choices while practising and going back. */
 choices:BuiltinShelfChoices;onChoices:Dispatch<SetStateAction<BuiltinShelfChoices>>;
}){
 const audition=useDojoListAudition();
 const originalRecords=useStore(originalLapStore,s=>s.file);
 const recentEntries=useStore(dojoRecentStore,s=>s.entries);
 useEffect(()=>{void originalLapStore.getState().initialize();},[]);
 const byId=useMemo(()=>new Map(BUILTINS.map(b=>[b.id,b])),[]);
 const {ownKeys,originalShifts,jazzVersions}=choices;
 const panelId=useId();
 const tabs=useRef<HTMLButtonElement[]>([]);
 const selected=jumpTo??category;
 const tabTrack=useSlidingPick(selected);
 const panel=usePanelChange<HTMLDivElement>(selected);
 const selectedInfo=shelfCategories.find(g=>g.id===selected)!;
 const changeCategory=(next:BuiltinShelfCategory,element:HTMLElement)=>{
  if(next===selected)return;
  audition.stop();
  element.closest('#main-content')?.scrollTo?.({top:0});
  onCategory(next);
 };
 const keyCategory=(ev:ReactKeyboardEvent<HTMLButtonElement>,index:number)=>{
  if(ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey)return;
  const count=shelfCategories.length;
  const next=ev.key==='ArrowRight'?(index+1)%count:ev.key==='ArrowLeft'?(index+count-1)%count:ev.key==='Home'?0:ev.key==='End'?count-1:undefined;
  if(next===undefined)return;
  ev.preventDefault();
  ev.stopPropagation();
  changeCategory(shelfCategories[next]!.id,ev.currentTarget);
  tabs.current[next]?.focus({preventScroll:true});
 };
 const focusTitle=jumpTo==='original'?ORIGINAL_GROUP_NAME:jumpTo==='jazz-progressions'?JAZZ_PROGRESSIONS_GROUP_NAME:undefined;
 const taskOf=(id:string,key:number):Task=>({kind:'progression',key:`builtin:${id}:1`,review:false,roots:[key],seconds:120});
 /** The key of a card: the list's key, or (for a progression that chooses its own) the one picked on the card. */
 const keyOf=(id:string)=>{const b=byId.get(id)!;if(!choosesOwnKey(b))return root;const options=candidateKeys(b.practiceKeys);return ownKeys[id]??(options.includes(root)?root:options[0]!);};
 const activeBuiltin=BUILTIN_GROUPS.find(group=>group.group===selected);
 const chordNames=new Map((activeBuiltin?.ids??[]).map(id=>[id,buildBuiltin(id,keyOf(id)).chords.map(c=>c.chord.label)]));
 /** P22-01 §3-1-7: the standard progressions practised last (at most three), newest first. */
 const recent=recentEntries.filter(e=>e.kind==='standard'&&byId.has(e.id)).slice(0,3);
 return <div className="dojo-choose-page dojo-builtin-page" data-r6-category={jumpTo} data-catalogue-group={selected}>
  {/* P27-03-fix-2 F17: the heading and the jump buttons are one band that stays on top while the list scrolls. */}
  <div className="dojo-builtin-sticky">
  <div className="dojo-builtin-head">
   <DojoBackButton label={HOME_BACK_LABEL} onBack={onBack}/>
   <h1><KeysStudioCover family="dojo"/> {focusTitle??"定番の進行"}</h1>
   <span className="dojo-builtin-keypick">
    <button type="button" className="dojo-random-toggle" data-testid="dojo-random-toggle" aria-pressed={random} onClick={()=>onRandom(!random)}>ランダム</button>
   </span>
   {focusTitle?null:<DojoHelp label="キーとランダムの説明" text={LIST_HELP} testId="dojo-list-help"/>}
   <FnLegend/>
  </div>
  {focusTitle?null:<><fieldset className="dojo-builtin-key-grid">
   <legend>定番のキー</legend>
   {NAMES.map((name,i)=><label key={i}>
    <input type="radio" name="dojo-builtin-tonic" value={i} checked={root===i} onChange={()=>onRoot(i)} data-testid={`dojo-key-choice-${i}`}/>
    <span>{name}</span>
   </label>)}
   {random?<small role="status">ランダム対象はおまかせで開始</small>:null}
  </fieldset>
  <nav ref={tabTrack} className="dojo-builtin-jump lv-motion-pick" aria-label="まとまりへ移る">{shelfCategories.map((entry,index)=><button
   key={entry.id} className="lv-choice" type="button" id={`${panelId}-${entry.id}`} ref={button=>{if(button)tabs.current[index]=button;}}
   aria-pressed={selected===entry.id} aria-controls={panelId} data-testid={`dojo-catalogue-category-${entry.id}`}
   onClick={event=>changeCategory(entry.id,event.currentTarget)} onKeyDown={event=>keyCategory(event,index)}
  >{entry.label} {entry.count}</button>)}</nav></>}
  </div>
  <div ref={panel} id={panelId} role="region" aria-labelledby={focusTitle?undefined:`${panelId}-${selected}`} aria-label={focusTitle}>
  {(selected==='original'||selected==='jazz-progressions')&&audition.failed?<p role="status">試聴を再生できませんでした。</p>:null}
  {!focusTitle&&recent.length?<section className="dojo-builtin-group dojo-builtin-recent" data-testid="dojo-recent-row">
   <h2>最近やった</h2>
   <div className="dojo-list">{recent.map(entry=>{const b=byId.get(entry.id)!,key=entry.key??0,name=builtinDisplayName(b),randomKey=Boolean(entry.random)&&!isLong(b);
    return <button type="button" className="dojo-card dojo-recent-card" key={entry.id} data-recent={entry.id} data-focus-key={`recent:${entry.id}`} aria-label={`${name} を練習する（${randomKey?'ランダムキー':keyLabel(key,b.mode)}）`} onClick={()=>randomKey?onEndless(entry.id):onPractice(taskOf(entry.id,key))}>
     <b>{name}</b>
     <span className="dojo-builtin-degrees"><FnDegrees degrees={b.fullDegrees} mode={b.mode}/></span>
     <small>{randomKey?'ランダムキー':`${keyLabel(key,b.mode)}：${buildBuiltin(b.id,key).chords.map(c=>displayChordLabel(c.chord.label)).join(' → ')}`}</small>
    </button>;})}</div>
  </section>:null}
  {BUILTIN_GROUPS.filter(g=>g.group===selected).map(g=><section className="dojo-builtin-group" id={`dojo-builtin-${g.group}`} key={g.group}>
   <h2>{g.name}<small>{g.description}</small></h2>
   <div className="dojo-list">{g.ids.map(id=>{const b=byId.get(id)!,own=choosesOwnKey(b),long=isLong(b),key=keyOf(id),task=taskOf(id,key),options=candidateKeys(b.practiceKeys),record=recordOf(task);
    const recorded=new Set(Object.keys(record?.keys??{}).map(Number));
    return <article className="dojo-card dojo-builtin-card dojo-card-whole" data-long={long||undefined} key={id}>
     <div className="dojo-builtin-title"><CardHeading name={builtinDisplayName(b)} focusKey={`practice:${task.key}`} onPress={()=>random&&!long?onEndless(id):onPractice(task)}/><span className="dojo-badge">{stateLabel(task)}</span></div>
     <div className="dojo-builtin-degrees"><FnDegrees degrees={b.fullDegrees} mode={b.mode}/></div>
     {b.usage?<p className="dojo-builtin-usage">{b.usage}</p>:null}
     <p className="dojo-builtin-chords">{keyLabel(key,b.mode)}：{chordNames.get(id)!.map(displayChordLabel).join(' → ')}</p>
     {own?<div className="dojo-builtin-ownkey" data-testid="dojo-ownkey">
      <label><span>キー</span><Select aria-label={`${builtinDisplayName(b)}のキー`} value={key} onChange={e=>{const choice=Number(e.target.value);onChoices(current=>({...current,ownKeys:{...current.ownKeys,[id]:choice}}));}}>{options.map(k=><option value={k} key={k}>{NAMES[k]}</option>)}</Select></label>
      <button type="button" data-testid="dojo-omakase" onClick={()=>{const sample=Math.random();onChoices(current=>({...current,ownKeys:{...current.ownKeys,[id]:pickKey(options,recorded,current.ownKeys[id]??key,sample)}}));}}>おまかせ</button>
      <DojoKeyGrid record={record} limit={keyLimit} current={key} only={options}/>
     </div>:null}
     {b.todayPool?<div className="dojo-builtin-actions"><CardMenu disabled={themeDisabled} onTheme={()=>onTheme(task)}/></div>:null}
    </article>;})}</div>
  </section>)}
  {/* Original is not a candidate of today’s plan; 完奏 is kept apart from the clears. */}
  {selected==="original"?<section className="dojo-builtin-group" id="dojo-builtin-original">
   <h2>{ORIGINAL_GROUP_NAME}<small>自分の MIDI から。左手・右手の実際の音を、そのまま弾きます</small></h2>
   <div className="dojo-list">{ORIGINAL_IDS.map(id=>{
    const laps=originalRecords.laps[id]??{},total=totalLaps(laps),shift=originalShifts[id]??0,p=buildOriginal(id,shift);
    const auditionId=`original:${id}:${shift}`, listening=audition.isActive(auditionId);
    const played=Object.fromEntries(Object.entries(laps).map(([k,v])=>[Number(k),v.count]));
    return <article className="dojo-card dojo-builtin-card dojo-original-card dojo-card-whole" data-original={id} key={id}>
     <div className="dojo-builtin-title"><CardHeading name={originalTitle(id)} focusKey={`original:${id}`} onPress={()=>onOriginal(id,random?pickOriginalShift(played,shift,Math.random()):shift)}/><span className="dojo-badge">{total>0?`完奏 ${total}周`:'まだ'}</span>
      <DojoRowAudition title={originalTitle(id)} active={listening} onPress={()=>audition.play(auditionId,originalAuditionPlan(p.cards).notes)}/>
     </div>
     <div className="dojo-builtin-degrees"><FnDegrees degrees={p.degrees} mode="major"/></div>
     <p className="dojo-builtin-usage">実際の左手・右手の音を、そのまま覚えて弾きます。メロディなど、ほかの音は重ねて構いません。</p>
     <p className="dojo-builtin-chords">{NAMES[originalTonicOf(shift)]}：{p.cards.map(c=>displayChordLabel(c.label)).join(' → ')}</p>
     <div className="dojo-builtin-ownkey" data-testid="dojo-original-key">
      <label><span>キー</span><Select aria-label={`${originalTitle(id)}のキー`} value={shift} onChange={e=>{const choice=Number(e.target.value);if(listening)audition.stop();onChoices(current=>({...current,originalShifts:{...current.originalShifts,[id]:choice}}));}}>{ORIGINAL_KEYS.map(k=><option value={k.shift} key={k.tonic}>{NAMES[k.tonic]}{k.shift===0?'（元のキー）':''}</option>)}</Select></label>
      <span className="dojo-original-done" data-testid="dojo-original-done">完奏したキー：{Object.keys(laps).length?ORIGINAL_KEYS.filter(k=>laps[k.tonic]).map(k=>`${NAMES[k.tonic]} ${laps[k.tonic]!.count}`).join('・'):'まだありません'}</span>
     </div>
    </article>;})}</div>
  </section>:null}
  {/* Jazz’s 完奏 is kept in its own record, separate from regular clear records. */}
  {selected==="jazz-progressions"?<JazzProgressionGroup random={random} onOpen={onJazz} choices={jazzVersions} audition={audition}
   onChoice={(item,version)=>onChoices(current=>({...current,jazzVersions:{...current.jazzVersions,[item]:version}}))}/>:null}
  <footer className="dojo-catalogue-footer">全 {selectedInfo.count} 件</footer>
  </div>
 </div>;
}
