import { describe, expect, it } from "vitest";
import { suggestFingerings } from "./fingering";
import { section, type Note, type Part, type Song } from "./score";

const note=(k:number,t:number,d=1,h:Part="r"):Note=>({k,t,d,h,v:.8});
function song(notes:Note[]):Song {
  return {notes, tempos:[{t:0,bpm:120}], id:"test", title:"test", m:4, denominator:4, bars:8, assignment:"test"};
}
function line(keys:number[],hand:Part="r") {
  const notes=keys.map((k,t)=>note(k,t,1,hand));
  const fingers=suggestFingerings(song(notes));
  return notes.map(n=>fingers.get(n));
}

describe("song-wide fingering",()=>{
  it("plans the thumb crossing in both directions for either hand",()=>{
    const scale=[60,62,64,65,67,69,71,72];
    expect(line(scale)).toEqual([1,2,3,1,2,3,4,5]);
    expect(line(scale,"l")).toEqual([5,4,3,2,1,3,2,1]);
    expect(line([...scale].reverse())).toEqual([5,4,3,2,1,3,2,1]);
    expect(line([...scale].reverse(),"l")).toEqual([1,2,3,1,2,3,4,5]);
    expect(line(scale.concat(74,76,77,79,81,83,84))).toEqual([1,2,3,1,2,3,4,1,2,3,1,2,3,4,5]);
    expect(line(scale.slice(0,5))).toEqual([1,2,3,4,5]);
  });
  it("opens the hand for an arpeggio and allows leaps and repeated pitches",()=>{
    expect(line([60,64,67,72])).toEqual([1,2,3,5]);
    expect(line([60,64,67,72,76,79,84])).toEqual([1,2,3,1,2,3,5]);
    expect(line([60,60,60,84,85,67,70])).toEqual(Array(7).fill(expect.any(Number)));
  });
  it("prefers thumb and little finger for successive octaves",()=>{
    const notes=[60,62,64].flatMap((k,t)=>[note(k,t),note(k+12,t)]);
    const fingers=suggestFingerings(song(notes));
    expect(notes.map(n=>fingers.get(n))).toEqual([1,5,1,5,1,5]);
  });
  it("keeps a held key occupied and independent hands even at the same pitch",()=>{
    const hold=note(60,0,4), right=[note(64,0),note(65,1),note(67,2),note(69,3)];
    const left=[note(57,0,1,"l"),note(60,0,1,"l"),note(64,0,1,"l")];
    const notes=[hold,...left,...right];
    const fingers=suggestFingerings(song(notes));
    expect(fingers.size).toBe(notes.length);
    for(const n of right) expect(fingers.get(n)).toBeGreaterThan(fingers.get(hold)!);
    expect(left.map(n=>fingers.get(n))).toEqual([5,3,1]);
    expect(fingers.get(hold)).not.toBe(fingers.get(left[1]));
  });
  it("omits only unplayable attacks, even if a note from one lasts until the next chord",()=>{
    const impossible=[60,62,64,65,67,69].map(k=>note(k,1,k===60?3:1));
    const wide=[note(40,5),note(72,5)];
    const good=[note(55,0),note(45,1,1,"l"),note(64,2),note(60,6)];
    const all=[...impossible,...wide,...good].sort((a,b)=>a.t-b.t);
    const fingers=suggestFingerings(song(all));
    expect(good.every(n=>fingers.has(n))).toBe(true);
    expect([...wide,...impossible].some(n=>fingers.has(n))).toBe(false);
  });
  it("handles same-key reattacks before a prior note-off",()=>{
    const notes=[note(60,0,4),note(60,1),note(54,2)];
    expect(suggestFingerings(song(notes)).size).toBe(3);
  });
  it("uses the same fingering through an overlapping excerpt, without changing MIDI",()=>{
    const source=song([60,62,64,65,67,69,71,72].map((k,t)=>note(k,t)));
    const before=structuredClone(source);
    const map=suggestFingerings(source);
    const slice=section(source,{start:3,end:6,land:true},"r");
    expect(slice.targets.map(n=>map.get(n))).toEqual([1,2,3,4]);
    expect(source).toEqual(before);
  });
});
