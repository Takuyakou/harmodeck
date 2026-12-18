import { HoverTip } from "../../../components/ui";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { MidiBassSong } from "./model";

export type BarRange = { first: number; last: number };
export function extendLoop(loop: BarRange | undefined, tile: BarRange): BarRange | undefined {
  if (!loop) return tile;
  if (tile.first >= loop.first && tile.first <= loop.last) return undefined;
  return {first:Math.min(loop.first,tile.first),last:Math.max(loop.last,tile.last)};
}

const MiniLine = memo(function MiniLine({notes, first, stride}: {notes:MidiBassSong["bass"];first:number;stride:number}) {
  const low = Math.min(...notes.map(n=>n.pitch)), span = Math.max(8,Math.max(...notes.map(n=>n.pitch))-low);
  return <svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
          {notes.slice(0,64).map((n,i)=><rect key={i} x={(n.startBeat-(first-1)*4)*25/stride}
            y={16-(n.pitch-low)/span*15} width={Math.max(2,n.durationBeats*25/stride-1)} height={3} rx={1} fill="currentColor"/>)}
        </svg>;
});

export function BarMap({ song, from, last, loop, disabled, onSelect, onLoop }: {
  song: MidiBassSong; from: number; last: number; loop?: BarRange; disabled: boolean;
  onSelect: (bar:number)=>void; onLoop: (range?:BarRange)=>void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{anchor:number;end:number}>();
  const count = Math.ceil(song.lengthBeats/4);
  const stride = Math.max(2, Math.ceil(count / 256));
  const tiles = useMemo(()=>{
    const bins = Array.from({length:Math.ceil(count/stride)}, (_,i)=>({
      first:i*stride+1,last:Math.min(count,(i+1)*stride),notes:[] as typeof song.bass
    }));
    for (const note of song.bass) bins[Math.floor(note.startBeat/(stride*4))]?.notes.push(note);
    return bins;
  }, [song.bass, count, stride]);
  const range = drag ? {first:Math.min(drag.anchor,drag.end),last:Math.min(count,Math.max(drag.anchor,drag.end)+stride-1)} : loop;
  useEffect(()=>{
    const el = rail.current;
    const active = el?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!el || !active) return;
    const a = active.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (a.left < r.left || a.right > r.right) el.scrollTo?.({left:el.scrollLeft+a.left-r.left,behavior:"auto"});
  },[from]);
  useEffect(()=>{
    if (!drag) return;
    const cancel = ()=>setDrag(undefined);
    const release = (e:PointerEvent) => {
      if (e.button !== 2) return;
      cancel();
      if (disabled || !range) return;
      onLoop(drag.anchor === drag.end ? extendLoop(loop,range) : range);
    };
    window.addEventListener("pointerup",release);
    window.addEventListener("pointercancel",cancel);
    window.addEventListener("blur",cancel);
    return ()=>{window.removeEventListener("pointerup",release);window.removeEventListener("pointercancel",cancel);window.removeEventListener("blur",cancel);};
  },[drag,range,loop,disabled,onLoop]);
  return <div className="bs-map" ref={rail} role="group" aria-label="曲全体の帯" onContextMenu={e=>e.preventDefault()}>
    {tiles.map(tile=>{
      const {first,notes}=tile;
      const hit = range && first <= range.last && tile.last >= range.first;
      return <button type="button" className="lv-tip-host" key={first} data-bar={first} aria-pressed={first<=last && tile.last>=from}
        aria-label={first+"小節から練習"} disabled={disabled} data-loop={!!hit}
        onPointerDown={e=>{if(e.button===2){e.preventDefault();setDrag({anchor:first,end:first});}}}
        onPointerEnter={()=>{if(drag)setDrag({...drag,end:first});}}
        onKeyDown={e=>{if(e.key==="ContextMenu" || (e.shiftKey && e.key==="F10")){e.preventDefault();onLoop(extendLoop(loop,{first,last:tile.last}));}}}
        onClick={()=>onSelect(first)}>
        {String(first).padStart(2,"0")}
        <MiniLine notes={notes} first={first} stride={stride}/>
        <HoverTip placement="top" className="lv-tip-wrap">{hit ? "右クリックでループ解除" : "右クリックでループ指定・右ドラッグで範囲を選択"}</HoverTip>
      </button>;
    })}
  </div>;
}
