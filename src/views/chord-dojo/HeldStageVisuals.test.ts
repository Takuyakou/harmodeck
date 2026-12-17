import { describe, expect, it } from "vitest";
import { shownHeldIntervals } from "./HeldStageVisuals";
import { buildOriginal } from "../../domain/chordDojo/originalPractice";
import { buildJazzProgression, jazzListenNotes } from "../../domain/chordDojo/jazzProgressions";
import { originalAuditionPlan } from "./dojoAuditionNotes";

describe("display-only held card intervals", () => {
  it("does not invent attacks or sustain ends, even for carried notes", () => {
    const card={startBeat:4,durationBeats:4,expected:[40,45,60,65],carried:[40,45],left:[40,45],right:[60,65]};
    expect(shownHeldIntervals(card,[
      {pitch:40,startBeat:0,durationBeats:4.5,velocity:90}, // recorded carried note into this card
      {pitch:45,startBeat:0,durationBeats:4,velocity:90}, // meets boundary but never crosses it
      {pitch:60,startBeat:3.9,durationBeats:3,velocity:90}, // not marked carried
      {pitch:60,startBeat:4.5,durationBeats:6,velocity:90}, // starts late, continues beyond right edge
      {pitch:65,startBeat:8,durationBeats:1,velocity:90}, // belongs to next card
      {pitch:72,startBeat:4,durationBeats:1,velocity:90}, // never a target of this card
    ])).toEqual([
      {pitch:40,from:0,to:.5,hand:"left"},
      {pitch:60,from:.5,to:4,hand:"right"},
    ]);
  });

  it("retains the original release and rolled offsets only where present in the feed", () => {
    const original=buildOriginal("op-traditional-passing",1);
    const notes=originalAuditionPlan(original.cards).notes;
    const card=original.cards[0]!;
    const shown=shownHeldIntervals(card,notes);
    expect(shown.length).toBe(card.offsets.length);
    for(const event of card.offsets){
      expect(shown).toContainEqual({pitch:event.pitch,from:event.offsetBeats,to:Math.min(event.offsetBeats+event.durationBeats,card.durationBeats),
        hand:card.left.includes(event.pitch)?"left":"right"});
    }
  });

  it("draws authored Jazz simultaneous beats rather than adding fake arpeggiation", () => {
    const jazz=buildJazzProgression("jazz-progressions-003-a");
    const notes=jazzListenNotes(jazz);
    for(const card of jazz.cards){
      const shown=shownHeldIntervals(card,notes);
      expect(shown.map(note=>note.pitch)).toEqual(card.expected);
      expect(shown.every(note=>note.from===0&&note.to===card.durationBeats)).toBe(true);
    }
  });
});
