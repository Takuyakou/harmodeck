import type {MidiPreviewNote} from '../../audio/chordPreview';
import type {OriginalCard} from '../../domain/chordDojo/originalPractice';
import './heldStageVisuals.css';

export type HeldDisplayHand='both'|'left'|'right';
const HANDS=[['both','両手'],['left','左手'],['right','右手']] as const;

export function HeldHandControls({value,onChange}:{value:HeldDisplayHand;onChange:(next:HeldDisplayHand)=>void}){
 return <span role="group" aria-label="見本の手" className="dojo-held-hands">
  {HANDS.map(([hand,label])=><button type="button" key={hand} aria-pressed={hand===value} onClick={()=>onChange(hand)}>
   {hand==='both'?null:<i className={`dojo-${hand}-swatch`} aria-hidden="true"/>}{label}
  </button>)}
 </span>;
}

type TimedCard=Pick<OriginalCard,'startBeat'|'durationBeats'|'expected'|'carried'|'left'|'right'>;

/** Clip a recorded interval to this card. A prior note only appears here if the target really carries it. */
export function shownHeldIntervals(card:TimedCard,notes:readonly MidiPreviewNote[]){
 const start=card.startBeat,end=start+card.durationBeats;
 return notes.flatMap(note=>{
  if(note.startBeat>=end||note.startBeat+note.durationBeats<=start||
   !card.expected.includes(note.pitch)||(note.startBeat<start&&!card.carried.includes(note.pitch)))return [];
  return [{pitch:note.pitch,from:Math.max(0,note.startBeat-start),to:Math.min(end,note.startBeat+note.durationBeats)-start,
   hand:card.left.includes(note.pitch)?'left':card.right.includes(note.pitch)?'right':undefined}];
 });
}

/** Reuse the form of the existing card mini-roll but draw the actual intervals. Never render on a concealed answer. */
export function HeldTimingRoll({card,notes}:{card:TimedCard;notes:readonly MidiPreviewNote[]}){
 const intervals=shownHeldIntervals(card,notes);
 const ticks=Array.from({length:Math.ceil(card.durationBeats)},(_,i)=>i).concat(card.durationBeats);
 const low=Math.min(36,...card.expected),high=Math.max(84,...card.expected);
 const x=(beat:number)=>100*beat/card.durationBeats;
 const y=(pitch:number)=>36-32*(pitch-low)/(high-low);
 return <svg className="keys-mini-roll dojo-held-roll" data-testid="keys-mini-roll" aria-hidden="true" focusable="false"
  viewBox="0 0 100 40" preserveAspectRatio="none">
  {ticks.map(tick=><line key={tick} x1={x(tick)} x2={x(tick)} y1={0} y2={40} className="keys-roll-guide"/>)}
  {intervals.map(({pitch,from,to,hand},i)=><line key={i} className="keys-roll-note" data-hand={hand} data-midi={pitch}
   x1={x(from)} x2={x(to)} y1={y(pitch)} y2={y(pitch)}/>)}
 </svg>;
}
