import {useId,useState} from 'react';
import type {VaultProgression} from '../../domain/chordDojo/collect';
import type {Task} from '../../domain/chordDojo/store';
import {describeBlockMemo} from '../captureLabels';
import {progressionInRange} from '../../domain/chordDojo/recordScope';
import {CardHeading} from './PracticeFrame';
import {savedDojoPreview,useDojoListAudition} from './dojoListAudition';

interface Props {progressions:VaultProgression[];stateLabel:(key:string)=>string;themeBusy:boolean;onPractice:(task:Task)=>void;onTheme:(task:Task)=>void;}
export function SavedProgressionList(props:Props){
 const audition=useDojoListAudition();
 return <>
  {audition.failed?<p role="status">試聴を再生できませんでした。</p>:null}
  <div className="dojo-list dojo-saved-list dojo-r6-track-list">{props.progressions.map(p=><SavedProgressionCard key={p.key} progression={p}
    listening={audition.isActive(p.key)} onListen={()=>audition.play(p.key,savedDojoPreview(p))} {...props}/>)}</div>
 </>;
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
function SavedProgressionCard({progression:p,stateLabel,themeBusy,onPractice,onTheme,onListen,listening}:Props&{progression:VaultProgression;onListen:()=>void;listening:boolean}){
 const id=useId(),[expanded,setExpanded]=useState(false);
 const from=p.range?.startBar??1,to=p.range?.endBar??Math.max(1,...p.chordBars);
 const title=p.songTitle||p.displayName?.trim()||p.name;
 const sectionName=secondarySectionName(p.savedSectionName,title,from,to);
 const [start,setStart]=useState(String(from)),[end,setEnd]=useState(String(to));
 const a=Number(start),b=Number(end);
 const reason=!start||!end||!Number.isInteger(a)||!Number.isInteger(b)?'開始・終了小節を整数で入力してください。':a<from||b>to||a>to||b<from?`${from}〜${to}小節の範囲で指定してください。`:a>b?'開始小節は終了小節以下にしてください。':!progressionInRange(p,{startBar:a,endBar:b}).length?'この区間には練習できるコードがありません。':undefined;
 const task:Task={kind:'progression',key:p.key,review:false,roots:[0],seconds:120};
 const themeReason=themeBusy?'今日のレッスンを終了すると選べます。':undefined;
 return <article className="dojo-card dojo-saved-card dojo-card-whole">
  {/* P22-01 §3-2: the name is the primary (still named 「全体を練習する」), widened to the whole card. */}
  <CardHeading className="dojo-saved-title" name={title} label="全体を練習する" focusKey={`practice:${p.key}`} onPress={()=>onPractice(task)}/>
  <p className="dojo-saved-size">{sectionName?<><span className="dojo-saved-section">{sectionName}</span>{' ・ '}</>:null}全{to-from+1}小節 <span>・ 自分の進行</span></p>
  <p className="dojo-saved-state">練習状況：<span className="dojo-badge">{stateLabel(p.key)}</span></p>
  <div className="dojo-saved-secondary"><button type="button" aria-label={`${p.displayName??p.name}を試聴`} aria-pressed={listening} onClick={onListen}>{listening?'止める':'試聴'}</button><button type="button" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(!expanded)}>区間を選んで練習</button><details className="dojo-saved-details"><summary>詳細</summary><div>
   <p>進行名：{p.displayName??p.name}</p>
   <p>保存した進行：全{to-from+1}小節（保存内{from}〜{to}小節）</p>
   {p.sourceBarRange?<p>{p.sourceIsMidi?'元MIDI':'元の座標'}：{p.sourceBarRange.startBar}〜{p.sourceBarRange.endBar}小節</p>:null}
   {p.memo?<p>保存メモ：{describeBlockMemo(p.memo)}</p>:null}
   <p>テーマでは保存内の先頭から最大8小節を使います。時間予算や今日の確認枠によって選ばれない場合があります。</p>
  </div></details></div>
  {expanded?<div id={id} className="dojo-section-picker" data-testid={`section-picker:${p.key}`}>
   <label>開始小節<input type="number" min={from} max={to} step="1" value={start} aria-invalid={Boolean(reason)} aria-describedby={reason?`${id}-reason`:undefined} onChange={e=>setStart(e.target.value)} autoComplete="off" /></label>
   <label>終了小節<input type="number" min={from} max={to} step="1" value={end} aria-invalid={Boolean(reason)} aria-describedby={reason?`${id}-reason`:undefined} onChange={e=>setEnd(e.target.value)} autoComplete="off" /></label>
   {reason?<p id={`${id}-reason`} role="status">{reason}</p>:null}
   <button type="button" data-testid={`section-practice:${p.key}`} disabled={Boolean(reason)||themeBusy} onClick={()=>onPractice({...task,range:{startBar:a,endBar:b}})}>{a}〜{b}小節を練習する</button>
   {themeReason?<p>{themeReason}</p>:null}
  </div>:null}
  <div className="dojo-saved-theme"><button type="button" disabled={themeBusy}  aria-describedby={themeBusy?`${id}-theme`:undefined} onClick={()=>onTheme(task)}>今日のテーマにする</button>{themeReason?<small id={`${id}-theme`}>{themeReason}</small>:null}</div>
 </article>;
}
