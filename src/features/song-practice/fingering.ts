import { generateFingeringCandidates, type FingerNumber } from "../../domain/progressionFingering";
import { timeline, type Note, type Part, type Song } from "./score";

export type Fingerings = ReadonlyMap<Note, FingerNumber>;
type Shape = { fingers: readonly FingerNumber[]; cost: number };
type Path = { t: number; cost: number; notes: Note[]; fingers: Shape["fingers"]; prev?: Path };

// Generous simultaneous spans in semitones, indexed by the two fingers.
// These are model limits, not a measurement of the player's hand.
const reach = [
  [], [0,0,9,12,14,16], [0,0,0,6,9,12], [0,0,0,0,5,9], [0,0,0,0,0,6],
];
const white = [0,.5,1,1.5,2,3,3.5,4,4.5,5,5.5,6];
const position = (key: number) => 7*Math.floor(key/12) + white[key%12];
const accidental = (key: number) => !Number.isInteger(position(key));

function shapes(hand: Part, notes: Note[]): Shape[] {
  const group = generateFingeringCandidates({
    hand: hand==="r" ? "right" : "left", midiPitches: notes.map(n=>n.k),
  });
  if (group.status!=="supported") return [];
  const result: Shape[] = [];
  candidates: for (const { fingers, localCost } of group.candidates) {
    // The chord ranker's single-note prior favours the thumb. In a melody
    // the surrounding notes should decide which finger is free to move.
    let cost = notes.length===1 ? 0 : localCost * (notes.length===2 ? .015 : .055);
    for (let i=0;i<notes.length;i++) {
      const f=fingers[i], pitch=notes[i].k;
      if (accidental(pitch)) cost += f===1 ? 2 : f===5 ? 1 : 0;
      for (let j=0;j<i;j++) {
        const first=Math.min(f,fingers[j]), last=Math.max(f,fingers[j]);
        const span=pitch-notes[j].k;
        if (span>reach[first][last]) continue candidates;
        // Keep octave runs between thumb and little finger when available.
        if (span>=12 && (first!==1 || last!==5)) cost+=5;
        if (j===i-1) {
          const keys=position(pitch)-position(notes[j].k);
          cost += .8*Math.abs(keys-(last-first));
          if (keys>last-first && first!==1) cost += .45*(keys-(last-first));
        }
      }
    }
    result.push({fingers,cost});
  }
  return result;
}

// Mirror pitch for the left hand. In either hand a rising line can pass
// the thumb under, and a descending line can pass another finger over it.
function movement(a: Note, f: number, b: Note, g: number, seconds: number) {
  if (a.k===b.k) return f===g ? 0 : 1.6;
  const delta=(b.h==="r"?1:-1)*(position(b.k)-position(a.k));
  const low=delta>0?f:g, high=delta>0?g:f;
  const steps=Math.abs(delta);
  const shift=3.5+Math.min(steps,5)*.45;
  let cost=shift;
  if (high>low) {
    const strain=Math.abs(steps-(high-low));
    // Opening the hand for a broken chord costs less than repeatedly crossing.
    const stretch=low===1 ? .35 : high-low>=2 ? .68 : low===2 ? .66 : 1.35;
    cost=Math.min(shift,strain*(steps>high-low ? stretch : 1.5));
  } else if (high===1 && low!==1 && low!==5) {
    cost=Math.min(shift,2.3+Math.abs(3-low)*.85+Math.abs(steps-1)*.4);
    // Break ties in long white-key runs at the same E–F / B–C crossings
    // as the one-octave right-hand scale.
    if (b.h==="r" && steps===1 && Math.abs(b.k-a.k)===1) cost-=.1;
  } else if (high===low && steps<2) cost+=1;
  // In chromatic runs, favour 1 on the white key and 3 on the black.
  if (Math.abs(a.k-b.k)===1 && accidental(a.k)!==accidental(b.k)) {
    const [black,white]=accidental(a.k)?[f,g]:[g,f];
    if (white===1 && black===3) cost=Math.min(cost,.55);
  }
  // A rest permits a fresh hand position. Always use the original tempo.
  return cost*Math.min(1,.65/Math.max(.01,seconds));
}

function solve(song: Song, hand: Part, result: Map<Note,FingerNumber>) {
  const notes=song.notes.filter(n=>n.h===hand);
  const clock=timeline(song,100);
  const held=new Map<number,Note>();
  const cache=new Map<string,Shape[]>();
  let paths: Path[]=[];
  let previousTime=0;
  function finish() {
    if (!paths.length) return;
    let path: Path|undefined=paths.reduce((a,b)=>a.cost<=b.cost?a:b);
    while (path) {
      // A note held through several attacks has the same finger throughout.
      for (let i=0;i<path.notes.length;i++) {
        if (path.notes[i].t===path.t) result.set(path.notes[i],path.fingers[i]);
      }
      path=path.prev;
    }
    paths=[];
  }

  for (let i=0;i<notes.length;) {
    const t=notes[i].t;
    for (const [key,n] of held) if (n.t+n.d<=t+1e-7) held.delete(key);
    // A fresh attack of the same key supersedes the previous note-off.
    while (i<notes.length && notes[i].t===t) {
      const n=notes[i++];
      held.set(n.k,n);
    }
    if (held.size>5) { finish(); continue; }
    const active=[...held.values()].sort((a,b)=>a.k-b.k);
    const key=active.map(n=>n.k).join(",");
    let options=cache.get(key);
    if (!options) {
      options=shapes(hand,active);
      if (cache.size<2048) cache.set(key,options);
    }
    const now=clock.ms(t)/1000, elapsed=now-previousTime;
    previousTime=now;
    if (elapsed>2 && active.every(n=>n.t===t)) finish();
    const prior=paths[0]?.notes;
    const heldAt=active.map(n=>n.t===t ? -1 : prior?.indexOf(n) ?? -1);
    const next: Path[]=[];
    for (const {fingers,cost} of options) {
      if (!prior) {
        if (active.some((n,j)=>result.has(n) && result.get(n)!==fingers[j])) continue;
        next.push({t,cost,notes:active,fingers});
        continue;
      }
      let best: Path|undefined, min=Infinity;
      for (const p of paths) {
        if (heldAt.some((idx,j)=>idx>=0 && p.fingers[idx]!==fingers[j])) continue;
        // Follow the outside voice and, for chords, the opposite edge too.
        const hi=prior.length-1, top=active.length-1;
        let move=movement(prior[hi],p.fingers[hi],active[top],fingers[top],elapsed);
        if (hi || top) move=(move+movement(prior[0],p.fingers[0],active[0],fingers[0],elapsed))/2;
        if (p.cost+move<min) { min=p.cost+move; best=p; }
      }
      if (best) next.push({t,cost:min+cost,notes:active,fingers,prev:best});
    }
    if (!next.length) {
      finish();
      // Do not retroactively label an impossible attack on a later release.
      continue;
    }
    paths=next;
  }
  finish();
}

/** Solve both complete parts once. No practice range, hints or speed enter the model. */
export function suggestFingerings(song: Song): Fingerings {
  const result=new Map<Note,FingerNumber>();
  solve(song,"r",result);
  solve(song,"l",result);
  return result;
}
