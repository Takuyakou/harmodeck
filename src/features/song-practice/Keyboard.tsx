import { useContext, useMemo, useRef, type CSSProperties } from "react";
import { Mouse } from "lucide-react";
import { black, FingerGuide, Guide, name, names, seq } from "./Engraving";
import { lastIndex, mod, wants, type Note } from "./score";
import type { Session } from "./Session";
export const keys: Record<string,number> = Object.fromEntries([
  ...Array.from("awsedftgyhujko;",(ch,i)=>[ch,60+i]),
  ...Array.from("zxcvbnm,",(ch,i)=>[ch,[48,50,52,53,55,57,59,60][i]])]);
const symbols={ok:"✓",bad:"×",miss:"·",early:"早",late:"遅",r:"",l:""};
const units=(n:number)=>"calc("+n*100+"% / var(--song-beats,6))";
function geometry(notes:Note[],zoom:boolean) {
  let lo=21,hi=108;
  if(zoom && notes.length) {
    const min=notes.reduce((x,n)=>Math.min(x,n.k),108), max=notes.reduce((x,n)=>Math.max(x,n.k),21);
    lo=Math.max(21,Math.floor((min-2)/12)*12);
    hi=Math.min(108,Math.ceil((max+3)/12)*12-1);
    while (hi-lo<47) {
      if(lo>21&&(hi===108||min-lo<=hi-max)) lo=Math.max(21,lo-12);
      else hi=Math.min(108,hi+12);
    }
  }
  const shown=seq(hi-lo+1).map(i=>i+lo);
  const count=shown.filter(k=>!black(k)).length;
  const x:string[]=[];
  let white=0;
  for (const k of shown) x[k]=100*(black(k)?white:white++ + .5)/count+"%";
  return {shown,count,x};
}

export function Keyboard({s,zoom,keyEvent,refresh}:{
  s:Session;zoom:boolean;keyEvent:(k:number,down:boolean)=>void;refresh:()=>void;
}) {
  const {part,groups,landing}=s.slice;
  const fingers=useContext(FingerGuide);
  const {shown,count,x}=useMemo(()=>geometry(zoom?s.song.notes.filter(n=>
    n.t>=s.p.start&&n.t<s.p.end+(s.p.land?s.song.m:0)):[],zoom),[s.song,s.p,zoom]);
  const drag=useRef<{y:number;at:number}>();
  const t=s.cursor, base=Math.floor(t/4)*4;
  const octave=useMemo(()=>part.filter(n=>n.t+n.d>=base-4&&n.t<=base+12),[part,base]);
  const byKey=useMemo(()=>{
    const keys=new Map<number,Note[]>();
    if (fingers) for (const note of s.slice.targets) {
      const list=keys.get(note.k);
      if (list) list.push(note);
      else keys.set(note.k,[note]);
    }
    return keys;
  },[s.slice,fingers]);
  const here=groups[lastIndex(groups,g=>g.t<=t+.000001)];
  const next=s.waiting?groups[s.gate]:here;
  const hint=s.demo||s.peek!==undefined ? 0:s.step.hint;
  const seek=(at:number)=>{s.inspect(at);refresh();};
  return <div className="pianoPlane" style={{"--wc":count} as CSSProperties}
    aria-hidden={s.plan.paper} ref={el=>{if(el)el.inert=s.plan.paper}}>
    <Guide s={s}/>
    <div className="roll" aria-label="縦ロール" data-seekable={!s.live}
      onWheel={e=>{if(!s.live)seek(t+Math.sign(e.deltaY)*.5);}}
      onPointerDown={e=>{if(!s.live){drag.current={y:e.clientY,at:t};e.currentTarget.setPointerCapture(e.pointerId);}}}
      onPointerMove={e=>{
        if(!drag.current) return;
        const value=drag.current.at+Math.round((e.clientY-drag.current.y)*12/e.currentTarget.clientHeight)/2;
        if(value!==s.cursor) seek(value);
      }} onLostPointerCapture={()=>{drag.current=undefined;}}>
      {shown.filter(k=>k%12===0||k%12===5).map(k=><div key={k} className={"lane "+(k%12===0?"oct":"")}
        style={{left:"calc("+x[k]+" - 50% / var(--wc))",width:(k%12===0?3:4)*100/count+"%"}}/>)}
      <div className="moving" style={{transform:"translateY("+units(t-base)+")"}}>
        {seq(17).map(i=>{
          const date=base-4+i, bar=mod(date,s.song.m)===0, land=date===landing;
          const label=String(Math.floor(date/s.song.m)+1).padStart(2,"0");
          return <div key={i} className={"rule "+(bar?"bar ":"")+(land?"landing":"")} style={{bottom:units(date-base)}}>
            {date>=s.start&&date<=(landing??s.p.end)&&(bar||land)&&<><span>{label}</span><span>{land?"着地":label}</span></>}
          </div>;
        })}
        {hint>=2?groups.filter(g=>g.t>=base-4&&g.t<=base+12).map(g=><i key={g.t} className="pulse" style={{bottom:units(g.t-base)}}/>):
          octave.filter(n=>s.back||wants(s.hand,n)).map(n=>
            <div key={n.t+"/"+n.h+"/"+n.k} className={"fall "+n.h+(wants(s.hand,n)?" own":" auto")+(black(n.k)?" sharp":"")}
              style={{bottom:units(n.t-base),height:"max(5px, calc("+units(n.d)+" - 2px))",left:x[n.k]}}>
              {n.d>.26&&<span>{names[n.k%12]}</span>}
              {fingers?.has(n)&&<b className="rollFinger">{fingers.get(n)}</b>}
            </div>)}
      </div>
      <div className="strike"/>
      {!s.live&&<div className="audition"><Mouse size={16}/>{s.peek==null?"ホイールで音取り":"移動して試聴　Esc で戻る"}</div>}
      {[...s.flash].map(([k,f])=>x[k]&&symbols[f.mark]&&<span key={f.seq} className={"impact "+f.mark} style={{left:x[k]}}>{symbols[f.mark]}</span>)}
    </div>
    <div className="keys" aria-label={shown.length+"鍵のピアノ"}>
      {shown.map(k=>{
        const attack=next?.notes.find(n=>n.k===k&&(s.waiting||n.t+Math.max(n.d,.3)>t));
        // Keep the finger on a tied/held key as the other voices move on.
        const list=byKey.get(k);
        const held=list?.[lastIndex(list,n=>n.t<=t)];
        const n=!hint&&(attack ?? (held && held.t+held.d>t ? held : undefined));
        const f=s.flash.get(k)?.mark, state=f||(s.held.has(k)||s.pcKeys.has(k)?"pressed":"");
        return <button key={k} aria-label={name(k)} data-note={k} tabIndex={-1} data-flash={state}
          className={"key "+(black(k)?"black":"white")+(n?" target "+n.h:"")+" "+state} style={{left:x[k]}}
          onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);keyEvent(k,true);}}
          onLostPointerCapture={()=>keyEvent(k,false)} onPointerUp={()=>keyEvent(k,false)}>
          {n&&fingers?.has(n)?<b className="keyFinger">{fingers.get(n)}</b>:k===60&&<i/>}<span>{f&&symbols[f]||(n||k%12===0||k===21?name(k):"")}</span>
        </button>;
      })}
    </div>
  </div>;
}
