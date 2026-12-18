import { HoverTip } from "../../../components/ui";
import { useMemo } from "react";
import { STANDARD_BASS_TUNINGS } from "../domain/constants";
import { recommendFretPositions, StageFretboard, type PlacedFretDot } from "../stage/Stage";
import type { BassHomeInstrument } from "../ui/BassPracticeHome";
import type { midiBassWindow } from "./model";
import { noteName } from "./noteName";
import "./score.css";

type Part = ReturnType<typeof midiBassWindow>;

// Electric bass is written one octave above sounding pitch. The bottom line is written G2.
function staffStep(pitch: number) {
  return Math.floor(pitch / 12) * 7 + [0,0,1,1,2,3,3,4,4,5,5,6][pitch % 12] - 18;
}

export function BassScore({ part, beat, instrument, staff, board, chords, onSeek }: {
  part: Part; beat: number; instrument: BassHomeInstrument;
  staff: boolean; board: boolean; chords: readonly {startBeat:number;label:string}[];
  onSeek?: (beat: number) => void;
}) {
  const { stringCount, fretRange, handedness } = instrument;
  const tuning = STANDARD_BASS_TUNINGS[stringCount];
  const positions = useMemo(() => recommendFretPositions(part.bass.map(n => n.pitch), tuning, fretRange),
    [part.bass, tuning, fretRange.min, fretRange.max]);
  const offset = Math.max(0, Math.floor(Math.min(beat, part.lengthBeats - .001) / 8) * 8);
  const length = Math.min(8, part.lengthBeats - offset);
  // Only render the current page during playback, even with thousands of events.
  const page = useMemo(()=>{
    const shown = (b:number) => b>=offset && b<offset+length;
    return {
      bass: part.bass.flatMap((n,i)=>n.startBeat+n.durationBeats>offset && n.startBeat<offset+length ? [i] : []),
      drums: part.drums.filter(n=>shown(n.startBeat) && n.pitch>=35 && n.pitch<=40),
    };
  },[part,offset,length]);
  const x = (value: number) => (value - offset) / length * 100 + "%";
  const current = part.bass.findIndex(n => n.startBeat <= beat && n.startBeat + n.durationBeats > beat);
  const next = part.bass.findIndex(n => n.startBeat > beat);
  const dots: PlacedFretDot[] = [];
  for (const i of [current, next]) {
    const position = positions[i];
    if (!position || (i === next && part.bass[current]?.pitch === part.bass[i].pitch)) continue;
    const pitch = part.bass[i].pitch;
    dots.push({ position, midiNote:pitch, label:noteName(pitch), tone:i === next ? "next" : undefined });
  }
  const lines = staff ? 5 : stringCount;
  const step = staff ? 4.25 : 24 / (lines - 1);
  const y = (i:number) => (staff ? 66 : 73) - i * step + "%";
  const visible = (b:number) => b >= offset && b < offset + length;
  const now = positions[current];
  return <>
    <div className="bs-paper" data-staff={staff} data-page={part.startBar+offset/4}>
      <div className="bs-margin">{staff ? "五線" : "TAB"}</div>
      <div className="bs-page" key={part.startBeat+offset} aria-label="お手本の段"
        onClick={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          const value = (e.clientX-rect.left)/rect.width * length;
          onSeek?.(offset + Math.max(0,Math.min(length-.25,Math.round(value*4)/4)));
        }}>
        {Array.from({length: lines}, (_, i) => <div key={i} className="bs-string" style={{top:y(staff ? 2*i : i*2)}}>
          {!staff && <b>{noteName(tuning[i]).replace(/-?\d+$/,"")}</b>}
        </div>)}
        {staff && <span className="bs-clef">𝄢</span>}
        {Array.from({length}, (_, i) => <div className="bs-beat" key={i} data-down={i%4===0} style={{left:x(offset+i)}}>
          {i%4===0 && <b>{part.startBar+(offset+i)/4}</b>}
          <small>{i%4+1}</small>
        </div>)}
        {chords.filter(c=>visible(c.startBeat)).map((c,i)=><strong className="bs-chord" key={i} style={{left:x(c.startBeat)}}>{c.label}</strong>)}
        {page.bass.map(i => {
          const n = part.bass[i];
          const pos = positions[i];
          const row = staff ? staffStep(n.pitch) : pos ? pos.stringIndex * 2 : -1;
          const left = Math.max(offset,n.startBeat);
          const label = noteName(n.pitch) + (pos ? " " + (stringCount-pos.stringIndex)+"弦 "+pos.fret : "");
          const ledger = staff ? Array.from({length:Math.max(0,Math.floor(Math.max(-row,row-8)/2))},(_,j)=>row<0?-2-j*2:10+j*2) : [];
          return <div className="bs-note lv-tip-host" key={i} data-active={current===i} role="img" aria-label={label}
            style={{left:x(left),top:y(row),width: (Math.min(n.startBeat+n.durationBeats,offset+length)-left)/length*100+"%"}}>
            {ledger.map(l=><i key={l} style={{top:(row-l)*step+"cqh"}}/>)}
            <b>{staff ? ([1,3,6,8,10].includes(n.pitch%12) ? "♯●" : "●") : pos ? pos.fret : noteName(n.pitch)}</b>
            <HoverTip placement={row > 4 ? "bottom" : "top"} end={left - offset > length * .9}>{label}</HoverTip>
          </div>;
        })}
        {part.drums.length > 0 && <div className="bs-drums">
          <span>Kick</span><span>Snare</span>
          {page.drums.map((n,i)=><i key={i} data-snare={n.pitch>36} style={{left:x(n.startBeat)}}/>)}
        </div>}
        <div className="bs-cursor" style={{left:x(beat)}}/>
      </div>
    </div>
    {board && <div className="bs-board">
      <div><b>指板</b>{"\u3000"}{current>=0 && noteName(part.bass[current].pitch)}{"\u3000"}{now ? (stringCount-now.stringIndex)+"弦　"+now.fret+"フレット" : current>=0 ? "設定音域外" : ""}
        <span>{"●\u3000今の音\u3000\u3000 ○\u3000次の音"}</span></div>
      <StageFretboard placedDots={dots} stringCount={stringCount} fretRange={fretRange} handedness={handedness}/>
    </div>}
  </>;
}
