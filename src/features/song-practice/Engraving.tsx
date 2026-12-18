/** Stationary score, proportional external notation and two-system paper.
 * Layout uses the supplied v9 engraving geometry. Both staves share anchors;
 * duration and beam hints here never change any performed time. */
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, PanelTopClose, PanelTopOpen, Play, RotateCcw, Square } from "lucide-react";
import { clamp, groupByTime, lastIndex, mod, wants, type Part, type Grade, type Group, type Note, type Song } from "./score";
import type { Session } from "./Session";
import type { Fingerings } from "./fingering";

export const FingerGuide=createContext<Fingerings|undefined>(undefined);

export const seq=(n:number)=>Array.from({length:n},(_,i)=>i);
export const black=(k:number)=>[1,3,6,8,10].includes(k%12);
export const names = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
export const syll = "ド ド♯ レ レ♯ ミ ファ ファ♯ ソ ソ♯ ラ ラ♯ シ".split(" ");
export const name=(k:number)=>names[k%12]+(Math.floor(k/12)-1);
const staffStep=(k:number)=>Math.floor(k/12)*7+[0,0,1,1,2,3,3,4,4,5,5,6][k%12];
const pad=(n:number)=>String(n).padStart(2,"0");
const inkGrade={ok:"正解",bad:"ミス",miss:"弾き漏れ",early:"早い",late:"遅い"};
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
type Bar = {i:number; a:number; b:number; notes:Group[]; simple:boolean};
type Page = {bars:Bar[];start:number;end:number;cue?:Group;landing?:boolean};
interface Chord {
  t:number; notes:{source:Note;k:number;y:number;d:number}[]; high:number; low:number;
  d:number; cue:boolean; down:boolean; stem:boolean; flags:number; open:boolean;
  tip:number; beam?:Chord[]; ledger:number[]; x:number; sx:number;
  simple:boolean; room:number; durationWidth:number; gradeY:number; labelSpace?:number;
}
function useSize(layout?:string) {
 const ref=useRef<HTMLDivElement>(null);
 const [size,set]=useState({w:900,h:200});
 useLayoutEffect(()=>{
   const el=ref.current!;
   const measure=()=>{const w=el.clientWidth,h=el.clientHeight;if(w&&h)set(old=>old.w===w&&old.h===h?old:{w,h})};
   // Measure layout changes before paint. ResizeObserver alone leaves one
   // frame using the previous aspect ratio when a staff opens or closes.
   const ro=new ResizeObserver(measure); ro.observe(el); measure(); return()=>ro.disconnect();
 },[layout]);
 return {ref,...size};
}
export function MeterDigit({x,y,value}:{x:number;y:number;value:number}){
 if(value!==4)return <text x={x} y={y-2}>{value}</text>
 return <path transform={'translate('+(x-9)+' '+(y-22)+')'} fillRule="evenodd" d="M10 0H15V13H18V16H15V19L17 20V21H7V20L10 19V16H0V13ZM10 4L3 13H10Z"/>
}
export function Clef({bass}:{bass:boolean}){return <>
 {bass?<g fill="currentColor"><path d="M22 67C54 51 47 27 32 27C21 27 18 39 23 42C23 34 33 34 33 41C33 48 18 50 18 38C18 20 50 20 50 39C50 53 33 65 22 68Z"/><circle r="2.7" cx="56" cy="32"/><circle r="2.7" cx="56" cy="44"/></g>:<g fill="currentColor">
 <path fillRule="evenodd" d="M38 64C18 52 54 32 55 59C56 79 17 87 15 59C13 37 52 25 39 4C27 11 27 25 31 39L41 80C43 94 25 95 25 85C25 78 33 79 33 84C33 88 29 88 28 88C33 94 41 88 39 80L29 39Q22 13 38 2C61 25 15 45 20 65C24 81 52 77 50 60C49 43 27 52 38 64Z"/></g>}
</>}
export function Sign({flat}:{flat:boolean}){return <>{flat?<path fillRule="evenodd" d="M0 -19 H2 V-3 Q12 -10 12 -2 Q12 3 0 8 Z M2 -1 V5 Q9 1 8 -3 Q7 -5 2 -1Z"/>:<path d="M1 -12h1.8v26H1zM8 -14h1.8v26H8zM-2 -5l15 -4v4L-2 -1zM-2 5l15 -4v4l-15 4z"/>}</>}
function GradeSign({x,y,type}:{x:number;y:number;type:Grade}){
 return <g transform={'translate('+x+' '+y+')'} className={'gradeSign '+type} aria-label={inkGrade[type]}>
 {type==='bad'?<path d="M-5 -5L5 5M5 -5L-5 5"/>:type==='ok'?<path d="M-6 0L-2 4L6 -5"/>:type==='miss'?<circle r="6" strokeDasharray="3 4"/>:<text textAnchor="middle" y="4">{type==='late'?'遅':'早'}</text>}</g>
}
// A short, stationary reading window. Only the display is grouped; MIDI time is untouched.
function readingPages(events:Group[],narrow:boolean,s:Session["p"],song:Song,landing?:number,limitBars=2){
 const m=song.m,end=s.end,start=s.start
 const byBar=new Map<number,Group[]>()
 for(const g of events){
  if(g.t>=end)break
  const k=Math.floor(g.t/m)
  if(!byBar.has(k))byBar.set(k,[])
  byBar.get(k)!.push(g)
 }
 const slices:Bar[]=[]
 for(let i=Math.floor(start/m);i<Math.ceil(end/m);i++){
  const a=Math.max(start,i*m),b=Math.min(end,(i+1)*m)
  const list=byBar.get(i)||[],size=narrow?14:24
  const parts=Math.max(1,Math.ceil(list.length/size))
  for(let j=0;j<parts;j++){
   const l=Math.floor(j*list.length/parts),r=Math.floor((j+1)*list.length/parts)
   slices.push({i,simple:needsSimple(list,song),a:j?list[l].t:a,b:j+1<parts?list[r].t:b,notes:list.slice(l,r)})
  }
 }
 const pages:Page[]=[]
 for(let j=0;j<slices.length;){
  const bars=[slices[j++]];let n=bars[0].notes.length
  while(j<slices.length&&bars.length<limitBars&&n+slices[j].notes.length<=(narrow?18:32)&&bars[bars.length-1].i!==slices[j].i){
   n+=slices[j].notes.length;bars.push(slices[j++])
  }
  const last=bars[bars.length-1],next=slices[j]
  const cue=next?next.notes[0]:landing!=null?events[events.length-1]:undefined
  pages.push({bars,start:bars[0].a,end:last.b,cue,landing:!next&&!!cue})
 }
 return pages
}
function buildPhrase(page:Page,aspect:number,hands:Part[],song:Song,print=false,numbered=false){
 const dual=hands.length===2
 const {bars,cue}=page
 const raw=bars.flatMap(b=>b.notes).concat(cue?[cue]:[])
 const rows=hands.map(h=>{
  const bass=h==='l',middle=bass?50:71
  const chords=raw.map(g=>{
   const notes=g.notes.filter(n=>n.h===h).map(n=>({source:n,k:n.k,y:(staffStep(middle)-staffStep(n.k))*6,d:n.d})).sort((a,b)=>b.k-a.k)
   if(!notes.length)return null
   const high=notes[0].y,low=notes[notes.length-1].y
   const d=Math.max(...notes.map(n=>n.d))
   return {t:g.t,notes,high,low,d,cue:g===cue,down:low+high<=0,stem:true,flags:0,open:false,tip:0,ledger:[],x:0,sx:0,simple:false,room:0,durationWidth:0,gradeY:0} as Chord
  }).filter((c):c is Chord=>c!==null)
  for(const [j,c] of chords.entries()){
   const next=chords[j+1],gap=next?next.t-c.t:0
   let value=gap>0&&Math.abs(gap-c.d)<Math.min(.16,gap*.36)?gap:c.d
   value*=4/song.denominator
   c.flags=value<.34?2:value<.72?1:0
   c.open=value>=1.72;c.stem=value<3.6
   if(c.cue){c.flags=0;c.stem=false;c.open=false}
   if(c.flags&&next&&Math.floor(c.t)===Math.floor(next.t)&&!next.cue&&gap<.71&&next.d<.72){
    const group=c.beam||[c];c.beam=group;group.push(next);next.beam=group
   }
  }
  for(const c of chords){
   if(c.beam)c.down=c.beam.reduce((sum,n)=>sum+n.high+n.low,0)<=0
   c.tip=c.down?Math.max(0,c.low+37):Math.min(0,c.high-37)
   const lines=new Set<number>()
   for(const p of c.notes){
    for(let y=-36;y>=p.y;y-=12)lines.add(y)
    for(let y=36;y<=p.y;y+=12)lines.add(y)
   }
   c.ledger=[...lines]
  }
  // Keep the clef, lines and rhythm stable for the whole phrase.
  const top=Math.min(-47,...chords.map(c=>Math.min(c.high-(c.notes.some(n=>black(n.k))?20:7),c.stem?c.tip:0)))
  const bottom=Math.max(44,...chords.map(c=>Math.max(c.low+8,c.stem?c.tip:0)))
  // Keep the fingering lane outside the staff and clear of the judgement marks.
  const margin=numbered ? 28 : 0
  return {h,bass,chords,top:top-(bass?0:margin),bottom:bottom+(bass?margin:0),y:0}
 })
 let y=print?24:20
 for(const row of rows){row.y=y-row.top;y=row.y+row.bottom+7}
 const height=y+(print?20:4),w=Math.max(420,height*aspect)
 const left=dual?112:98,right=w-9
 const cueArea=cue?clamp(w*.087,56,104):0
 const weight=(b:Bar)=>print?1:Math.max(.9,(b.b-b.a)*.76+b.notes.length*.15)
 const total=bars.reduce((v,b)=>v+weight(b),0)
 const positions=new Map<number,number>()
 let start=left
 const measures=bars.map(b=>{
  const width=(right-left-cueArea)*weight(b)/total
  const gap=clamp(width/(b.notes.length+2)*.68,b.notes[0]?.notes.some(n=>black(n.k))?27:19,38)
  const duration=b.b-b.a
  const offsets=b.notes.map((g,i)=>{
   const gapToNext=(b.notes[i+1]?.t??b.b)-g.t
   return Math.max(.23,Math.pow(gapToNext,.72))
  })
  const before=b.notes.length?Math.max(0,b.notes[0].t-b.a):0
  const units=offsets.reduce((v,n)=>v+n,before)||duration
  let x=before
  for(let i=0;i<b.notes.length;i++){
   positions.set(b.notes[i].t,print||b.simple?start+gap+(width-gap)*(b.notes[i].t-b.a)/duration:start+gap+(width-gap-6)*x/units)
   x+=offsets[i]
  }
  const item={...b,x:start,width};start+=width
  return item
 })
 if(cue)positions.set(cue.t,start+cueArea*.53)
 const xFor=(t:number)=>positions.get(t)!
 for(const row of rows){
  for(const c of row.chords){c.x=xFor(c.t);c.sx=c.x+(c.down?-6.8:6.8)}
  for(const c of row.chords){
   if(!c.beam||c.beam[0]!==c)continue
   const group=c.beam,z=group[group.length-1]
   const slope=clamp((z.tip-c.tip)/Math.max(1,z.sx-c.sx),-.16,.16)
   const endpoints=group.map(p=>p.tip-slope*(p.sx-c.sx))
   const base=c.down?Math.max(...endpoints):Math.min(...endpoints)
   for(const p of group)p.tip=base+slope*(p.sx-c.sx)
  }
 }
 const marks=raw.map(g=>({t:g.t,x:xFor(g.t),notes:g.notes}))
 const dist=Math.min(64,...marks.slice(1).map((p,i)=>p.x-marks[i].x))
 return {rows,measures,marks,w,height,left,right,dual,tail:start,cueWidth:cueArea,band:clamp(dist*.78,17,34)}
}
function EngravedNote({c,hand,state,session,print=false}:{c:Chord;hand:Part;state:string;session:Session;print:boolean}){
 const {x,sx,notes,stem,down,tip,flags,beam,open}=c
 const fingers=useContext(FingerGuide)
 // Read a chord from the lowest key to the highest, as on the keyboard.
 const numbers=fingers && notes.map(n=>fingers.get(n.source)).reverse().join("")
 const side=hand==="r"?-1:1
 const interactive=!session.live && session.run!=="result" && c.t>=session.p.start && (c.t<session.p.end || c.t===session.slice.landing)
 const group=session.slice.groups[lastIndex(session.slice.groups, g=>g.t<=c.t)]
 const markOf=(k:number)=>{
   if(group?.t!==c.t||!wants(session.hand,{h:hand})) return
   const n=group.notes.find(n=>n.k===k)
   return n&&session.judge.marks.get(n)
 }
 const grades=c.notes.map(n=>markOf(n.k))
 const verdict = (["bad","miss","early","late"] as Grade[]).find(g=>grades.includes(g)) ?? (grades.every(g=>g==="ok")?"ok":undefined)

 const sign=down?-1:1
 const dispatch=()=>{if(interactive)session.inspect(c.t)}
 return <g data-at={c.t} data-judged={verdict||undefined} className={'engraved '+hand+' '+state} data-cue={c.cue} data-playable={interactive} onClick={dispatch}>
 <title>{notes.map(n=>name(n.k)).join(' · ')}</title>
 <rect x={x-11} y={c.high-13} width="22" height={c.low-c.high+26} fill="transparent"/>
  {numbers&&<text className="scoreFingers" x={x} y={c.gradeY+side*18} data-fingers={numbers}
    textLength={c.labelSpace && c.labelSpace<numbers.length*(print?16:12) ? c.labelSpace : undefined}
    lengthAdjust="spacingAndGlyphs" textAnchor="middle" dominantBaseline="central">{numbers}</text>}
  {verdict&&<GradeSign x={x} y={numbers||print?c.gradeY:down?Math.min(-43,c.high-20):Math.max(43,c.low+20)} type={verdict}/>}
 {c.ledger.map(y=><path key={y} d={'M'+(x-12)+' '+y+'h24'} stroke="currentColor" strokeWidth="1.4"/>)}
 {!c.simple&&stem&&<line x1={sx} x2={sx} y1={down?c.high:c.low} y2={tip} stroke="currentColor" strokeWidth="1.85"/>}
 {!c.simple&&flags>0&&!beam&&seq(flags).map(i=><path key={i} transform={'translate('+sx+','+(tip+i*sign*8)+') scale(1,'+sign+')'} fill="currentColor" d="M-.9 0H.9C1 10 22 12 9 33C14 17 9 16 -.9 10Z"/>)}
 {notes.map(({k,y},i)=>{
  const offset=i%2&&Math.abs(y-notes[i-1].y)<=6?sign*12:0
  return <g key={k} data-grade={markOf(k)||undefined} transform={'translate('+(x+offset)+' '+y+')'}>
   {black(k)&&<g transform={'translate('+(-22-((i&&y-notes[i-1].y<24)?i%2*13:0))+' 0)'} fill="currentColor"><Sign flat={false}/></g>}
   <ellipse transform="rotate(-20)" rx="7.85" ry="5.55" fill="currentColor"/>
   {c.simple&&<path d={'M8 0h'+Math.max(2,Math.min(c.room,c.durationWidth*c.notes[i].d)-12)} stroke="currentColor" strokeWidth="2.5" opacity=".58"/>}
   {!c.simple&&open&&<ellipse rx="5.45" ry="2.75" transform="rotate(24)" className="hollow"/>}
  </g>
 })}
 </g>
}
function BeamNotes({chords,activeAt}:{chords:Chord[];activeAt:number}){
 return <g className="beams">{chords.flatMap((c,i)=>{
  const n=chords[i+1]
  if(c.simple||n?.simple||!c.beam||!n||n.beam!==c.beam)return []
  const sign=c.down?-1:1
  return seq(Math.max(n.flags,c.flags)).map(j=>{
   const a=j<c.flags?0:.64,b=j<n.flags?1:.36
   const x=(t:number)=>c.sx+(n.sx-c.sx)*t,y=(t:number)=>c.tip+(n.tip-c.tip)*t+sign*(j*8+1.85)
   return <line key={i+'-'+j} opacity={n.t<activeAt ? .51 : 1} x1={x(a)} x2={x(b)} y1={y(a)} y2={y(b)} stroke="currentColor" strokeWidth="4.9" strokeLinecap="square"/>
  })
 })}</g>
}


function needsSimple(list:Group[], song:Song){
 return song.denominator!==4 || list.some(g=>Math.abs(g.t*4-Math.round(g.t*4))>.01 ||
   g.notes.some(n=>n.d<.18||n.d>song.m||g.notes.some(o=>o.h===n.h&&Math.abs(n.d-o.d)>.14)))
}
// Keep the frozen systems independent of the transport. An unseen landing is always on the next line.
function systemsFor(x:Song,narrow:boolean,s:Session["p"]){
 const grouped=groupByTime(x.notes),barMap=new Map<number,Group[]>()
 for(const g of grouped){const i=Math.floor(g.t/x.m);if(!barMap.has(i))barMap.set(i,[]);barMap.get(i)!.push(g)}
 const lines:Page[]=[],cap=narrow?9:13;let bars:Bar[]=[]
 const save=()=>{if(bars.length){lines.push({bars,start:bars[0].a,end:bars[bars.length-1].b});bars=[]}}
 for(let i=0;i<x.bars;i++){
  const list=barMap.get(i)||[],a=i*x.m,b=(i+1)*x.m
  if(a===s.start||a===s.end)save()
  const dense=list.length>cap||list.some((g,j)=>j&&(g.t-list[j-1].t)<.32)
  if(dense)save()
  const split=dense?Math.max(1,Math.ceil(list.length/(cap*1.45))):1
  for(let j=0;j<split;j++){
   const l=Math.floor(j*list.length/split),r=Math.floor((j+1)*list.length/split)
   const notes=list.slice(l,r),begin=j?list[l].t:a,end=j+1<split?list[r].t:b
   const simple=needsSimple(notes,x)
   bars.push({i,a:begin,b:end,notes,simple})
   if(bars.length===2||dense)save()
  }
 }
 save();return lines
}
function layout(page:Page,aspect:number,hands:Part[],song:Song,print:boolean,numbered:boolean){
 const system=buildPhrase(page,aspect,hands,song,print,numbered)
 for(const bar of system.measures){
  if(!print&&!bar.simple)continue
  const marks=system.marks.filter(g=>g.t>=bar.a&&g.t<bar.b)
  const min=marks.some(g=>g.notes.some(n=>black(n.k)))?30:20
  let prior=bar.x
  for(const [i,g] of marks.entries()){
   g.x=Math.min(bar.x+bar.width-12-(marks.length-i-1)*min,Math.max(prior+min,g.x))
   if(marks.length*min+12>bar.width)g.x=bar.x+bar.width*(i+1)/(marks.length+1)
   prior=g.x
  }
  for(const row of system.rows){
   const chords=row.chords.filter(c=>c.t>=bar.a&&c.t<bar.b)
   for(const [i,c] of chords.entries()){
    const dx=marks.find(p=>p.t===c.t)!.x-c.x
    c.x+=dx;c.sx+=dx;c.simple=bar.simple;c.durationWidth=(bar.width-26)/(bar.b-bar.a)
    c.room=(chords[i+1]?.x??bar.x+bar.width)-c.x
   }
  }
 }
 for(const row of system.rows){
  const dy=row.h==='r'?Math.min(-49,...row.chords.map(c=>Math.min(c.tip,c.high-(c.notes.some(n=>black(n.k))?18:0))-13)):Math.max(49,...row.chords.map(c=>Math.max(c.tip,c.low)+13))
  for(const [i,c] of row.chords.entries()){
   c.gradeY=dy
   if(numbered){
    const left=row.chords[i-1]?.x??-Infinity, right=row.chords[i+1]?.x??Infinity
    c.labelSpace=Math.max(1,Math.min(c.x-left,right-c.x)-3)
   }
  }
 }
 return system
}
interface LineProps { session:Session; page:Page; hands:Part[]; aspect:number; print:boolean; active:boolean }
function Line({session:s,page,hands,aspect,print,active}:LineProps) {
  const numbered=!!useContext(FingerGuide);
  const score=useMemo(()=>layout(page,aspect,hands,s.song,print,numbered),[page,aspect,hands,s.song,print,numbered]);
  const {rows,measures,marks,w,height,left,right,dual,tail,band}=score;
  const first=rows[0].y-24, last=rows[rows.length-1].y+24;
  const t=s.cursor, index=lastIndex(marks,m=>m.t<=t+.000001);
  const pos=marks[index], next=marks[index+1];
  const showCursor=active && !s.noCursor && pos && s.run!=="result" && !s.exampleDone;
  let x=pos?.x;
  if(pos && !reduced() && (s.busy||s.waiting) && !s.waiting) {
    const end=next?.t ?? page.end;
    if(end>pos.t && (next || page.end<s.p.end))
      x+=((next?.x??right)-x)*clamp((t-pos.t)/(end-pos.t),0,1);
  }
  const label=Math.floor(page.start/s.song.m)+1;
  const from=s.drill?.a, to=s.drill?.b;
  const focus=from===undefined?[]:marks.filter(m=>m.t>=from&&m.t<=to!);
  return <svg className={"phraseSvg "+(print?"printScore":s.hand)} viewBox={`0 0 ${w} ${height}`}
    data-active={active} data-selected={page.end>s.p.start&&page.start<s.p.end}
    aria-label={label+"小節からの練習譜"} role="img">
    {focus.length>0&&<rect className="practiceFocus" x={focus[0].x-14} y={first-17}
      width={focus[focus.length-1].x-focus[0].x+28} height={last-first+34} fill="currentColor" opacity=".11"/>}
    {showCursor&&<g className="spot travelling" transform={`translate(${x} 0)`} aria-hidden="true">
      <rect x={-band*.35} width={band*.7} y={first-13} height={last-first+25} rx="3"/>
      <line y1={first-13} y2={last+12} stroke="currentColor" strokeWidth="1.35"/>
      <path d={`M-5 ${first-18}h10l-5 6Z`}/>
    </g>}
    {rows.map(row=><g key={row.h} transform={`translate(0 ${row.y})`} className={"staffRow "+row.h} data-play={wants(s.hand,row)}>
      {seq(5).map(j=><path key={j} d={`M${dual?19:4} ${j*12-24}H${right}`} className="staffLine"/>)}
      <g className="musicSymbol" transform={`translate(${dual?13:-2} -50)`}><Clef bass={row.bass}/></g>
      <g className="meter" textAnchor="middle"><MeterDigit x={left-19} y={0} value={s.song.m}/><MeterDigit x={left-19} y={24} value={s.song.denominator}/></g>
      <BeamNotes chords={row.chords} activeAt={!print&&pos?pos.t:-Infinity}/>
      {row.chords.map(c=><EngravedNote key={c.t} hand={row.h} c={c} print={print} session={s}
         state={(c.t===s.slice.landing?"landing ":c.t<s.p.start||c.t>=s.p.end?"outside ":"")+
           (showCursor&&pos.t===c.t?"current":!print&&c.t<t?"past":"next")}/>)}
    </g>)}
    {dual&&<path transform={`translate(0 ${first}) scale(1 ${(last-first)/160})`} fill="currentColor"
      d="M14 0C-6 24 26 68 3 80C26 92-6 136 14 160C2 130 30 92 6 80C30 68 2 30 14 0Z"/>}
    {measures.map(bar=><g key={bar.a} className="measureBar">
      <path d={`M${bar.x} ${first}V${last}`} className="measureLine"/>
      <text x={bar.x-5} y={first-12} textAnchor="end">{pad(bar.i+1)}</text>
      {bar.simple&&!s.busy&&<text className="simpleLabel" x={bar.x+8} y={first-12}>簡略譜</text>}
    </g>)}
    {page.cue&&<g className="measureBar ending">
      <path d={`M${tail} ${first-6}V${last+6}`} className="measureLine" strokeDasharray="4 4"/>
      <text x={tail} y={first-10} textAnchor="middle">{page.landing?"着地":pad(Math.floor(page.cue.t/s.song.m)+1)}</text>
    </g>}
    <path d={`M${right} ${first}V${last}`} className="measureLine"/>
  </svg>;
}
function Beats({s}:{s:Session}) {
 const b=mod(Math.floor(s.cursor+.000001),s.song.m);
 return <div className="beats">{seq(s.song.m).map(i=><i key={i} data-active={i===b}/>)}</div>;
}
export function Guide({s}:{s:Session}) {
  const [open,setOpen]=useState(true);
  // Size the frame for this passage, even when practising just one hand.
  const layout=!open?"collapsed":s.parts.length===2?"dual":"single";
  const single=s.hand!=="b";
  const {ref,w,h}=useSize(layout+(single?"-solo":""));
  const pages=useMemo(()=>readingPages(s.slice.printed,w<760,s.p,s.song,s.slice.landing),[s.slice,s.p,s.song,w<760]);
  const index=Math.max(0,lastIndex(pages,p=>p.start<=s.cursor));
  const parts=useMemo(()=>s.hand==="b"?s.parts:[s.hand],[s.hand,s.parts]);
  return <section className={"guide phraseGuide "+layout}>
    <div className="position">
      <div><strong>{pad(Math.floor(Math.max(s.start,s.cursor)/s.song.m)+1)}</strong><span>小節目</span></div>
      <div className="beat"><Beats s={s}/><span>{s.cursor<s.start?"予備拍 ":""}{mod(Math.floor(s.cursor),s.song.m)+1}拍目</span></div>
    </div>
    <div className="phrase" data-single={single} ref={ref}>{open&&<Line page={pages[index]} hands={parts} aspect={w/h} session={s} print={false} active/>}</div>
    <button className="icon" aria-label={open?"五線を閉じる":"五線を表示"} onClick={()=>setOpen(!open)}>{open?<PanelTopClose size={16}/>:<PanelTopOpen size={16}/>}</button>
  </section>;
}
export function Folio({s,act}:{s:Session;act:(fn:()=>void)=>void}) {
  const {ref,w,h}=useSize();
  const pages=useMemo(()=>systemsFor(s.song,w<830,s.p),[s.song,s.p,w<830]);
  const t=clamp(s.cursor,s.start,s.drill?.b??s.slice.landing??s.p.end-.00001);
  const index=Math.max(0,lastIndex(pages,p=>p.start<=t));
  const count=Math.min(2,pages.length);
  let first=Math.min(index,pages.length-count), shift=0;
  const page=pages[index];
  if(index>0 && index<pages.length-1 && page.start>s.start && s.busy && !reduced()){
    const u=clamp((t-page.start-.35)/Math.min(.65,(page.end-page.start)*.5),0,1);
    if(u<1) { first=index-1; shift=u*u*(3-2*u); }
  }
  // Browse without changing the clock, practice passage or grades.
  const [browse, setBrowse] = useState<number>();
  const following = s.live || !s.plan.paper;
  useLayoutEffect(() => { setBrowse(undefined); }, [following, pages, s.p, s.run, s.cursor]);
  const automatic = first;
  const last = pages.length-count;
  if (!following && browse !== undefined) first = clamp(browse,0,last);
  const preview = !following && first !== automatic;
  const rail = useRef<HTMLDivElement>(null);
  const turn = (direction: number) => {
    const next = clamp(first+direction,0,last);
    if (next === first || following) return;
    setBrowse(next);
    if (!reduced()) rail.current?.animate?.([
      { opacity:.55, translate:"0 " + (direction>0?12:-12) + "px" },
      { opacity:1, translate:"0 0" }
    ], {duration:190,easing:"ease-out"});
  };
  const visible=pages.slice(first,first+count+(shift>0?1:0));
  const sample=s.active==="sample";
  return <section className="paperStage" aria-label="楽譜" aria-hidden={!s.plan.paper} ref={el=>{if(el)el.inert=!s.plan.paper}}>
   <article className="folio" data-reading={preview||undefined}>
    <div className="paperHead">
      <div className="scoreTempo">♩ = {Math.round(s.time.at(t).bpm*s.speed/100)}</div>
      <h2>{s.song.title}</h2>
      {preview ? <span className="paperBeat" aria-live="polite">
        {pad(Math.floor(pages[first].start/s.song.m)+1)}–{pad(Math.ceil(pages[first+count-1].end/s.song.m))} 小節
      </span> : <div className="paperBeat" style={{visibility:s.noCursor?"hidden":"visible"}}>
        <span>{s.cursor<s.start?"予備拍":pad(Math.floor(t/s.song.m)+1)+" 小節"}</span><Beats s={s}/>
      </div>}
    </div>
    <div className="systems" ref={ref} onWheel={e=>act(()=>s.inspect(s.cursor+Math.sign(e.deltaY)*.5))}>
      <div ref={rail} className="musicRail" style={{"--line-height":100/count+"%",transform:`translateY(${-100*shift/count}%)`} as CSSProperties}>
        {visible.map(p=><Line key={p.start} page={p} session={s} hands={s.parts} aspect={w*count/h} active={!preview && p===page} print/>)}
      </div>
    </div>
    <div className="paperFoot">
      <div className="inkLegend">{(["ok","bad","miss","early"] as const).map(v=><span key={v} className={v}>
        {v==="early"?<b>早 / 遅</b>:<svg width="17" height="17" viewBox="-10 -10 20 20"><GradeSign x={0} y={0} type={v}/></svg>}
        {v==="early"?"タイミング":inkGrade[v]}</span>)}</div>
      {last>0 && <div className="pageTurn" role="group" aria-label="譜めくり">
        <button type="button" aria-label="前の段を見る" disabled={following||first===0} onClick={()=>turn(-1)}><ChevronLeft size={16}/></button>
        {preview?<button type="button" data-return="" onClick={()=>turn(automatic-first)}>演奏位置へ</button>
        :<span>{s.live?"自動送り":`${first+1}–${first+count} / ${pages.length} 段`}</span>}
        <button type="button" aria-label="次の段を見る" disabled={following||first===last} onClick={()=>turn(1)}><ChevronRight size={16}/></button>
      </div>}
      {s.drill?<button onClick={()=>act(()=>s.skip(performance.now()))}><RotateCcw size={16}/>元の区間へ</button>:
       <button className="sampleGrades" disabled={s.busy&&!sample} onClick={()=>act(()=>sample?s.stop():s.begin(performance.now(),"sample"))}>
         {sample?<Square size={16}/>:<Play size={16}/>} {sample?"デモを停止":"判定デモ"}</button>}
    </div>
   </article>
  </section>;
}
