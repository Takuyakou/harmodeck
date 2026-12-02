import {describe,it,expect} from 'vitest';
import golden from './__fixtures__/originalPractice.golden.json';
import product from './originalPractice.json';
import {buildOriginal,ORIGINAL_SHIFTS} from './originalPractice';

/**
 * P28-02 S7: Original Practice is its own clean voicing now. This fixture is the frozen snapshot of the product
 * data only (no external MIDI fingerprint, no raw source notes); the notes, the hands and the timing rules are
 * checked here, and every key is checked against the same snapshot.
 */
interface RawStruck { name: string; pitch: number; offsetBeats: number; durationBeats: number; velocity: number }
interface RawEvent {
  index: number; startBeat: number; durationBeats: number; label: string;
  expectedPitches: number[]; expectedNames: string[]; leftHand: string[]; rightHand: string[];
  heldFromPrevious: string[]; struck: RawStruck[];
}
interface RawProgression { id: string; tempoBpm: number; bars: number; events: RawEvent[] }
const GOLDEN = golden as unknown as { contract: string; progressions: RawProgression[] };
const PRODUCT = product as unknown as { progressions: RawProgression[] };
const round2 = (value: number) => Number(value.toFixed(2));
const pitchOf = (event: RawEvent, name: string) => event.expectedPitches[event.expectedNames.indexOf(name)]!;
const sorted = (ns: number[]) => [...new Set(ns)].sort((a, b) => a - b);

describe('P28-02: the clean source Golden never depends on an external MIDI file', () => {
  it('is the frozen snapshot of the two progressions and their twelve authored events', () => {
    expect(GOLDEN.contract).toBe('p12.5-original-clean-v2');
    const text = JSON.stringify(GOLDEN);
    for (const legacy of ['sourceSha256', 'sourceNotes', '"ppq"', 'provenance']) expect(text, legacy).not.toContain(legacy);
    expect(GOLDEN.progressions).toHaveLength(2);
    expect(GOLDEN.progressions.reduce((n, progression) => n + progression.events.length, 0)).toBe(12);
    for (const snapshot of GOLDEN.progressions) {
      expect(Object.keys(snapshot).sort()).toEqual(['bars', 'events', 'id', 'tempoBpm']);
      const progression = PRODUCT.progressions.find((entry) => entry.id === snapshot.id)!;
      expect(progression, snapshot.id).toBeDefined();
      expect(snapshot.tempoBpm).toBe(progression.tempoBpm);
      expect(snapshot.bars).toBe(progression.bars);
      expect(snapshot.events).toEqual(progression.events);
      for (const event of snapshot.events) {
        expect(Object.keys(event).sort()).toEqual(['durationBeats', 'expectedNames', 'expectedPitches', 'heldFromPrevious', 'index', 'label', 'leftHand', 'rightHand', 'startBeat', 'struck']);
      }
    }
  });

  it('splits every card into its two hands (all of it, once) and keeps only the previous card as held', () => {
    for (const { events } of GOLDEN.progressions) {
      events.forEach((event, index) => {
        expect([...event.leftHand, ...event.rightHand].map((name) => pitchOf(event, name)), `${event.label} #${index}`).toEqual(event.expectedPitches);
        expect(new Set(event.expectedPitches).size, `${event.label} #${index}`).toBe(event.expectedPitches.length);
        if (index === 0) {
          expect(event.heldFromPrevious).toEqual([]);
        } else {
          const before = new Set(events[index - 1]!.expectedPitches);
          for (const name of event.heldFromPrevious) expect(before.has(pitchOf(event, name)), `${event.label}: ${name}`).toBe(true);
        }
        // what is struck is exactly the left hand that is not kept down, then the right hand
        const kept = new Set(event.heldFromPrevious.map((name) => pitchOf(event, name)));
        const struckPitches = [...event.leftHand.filter((name) => !kept.has(pitchOf(event, name))), ...event.rightHand].map((name) => pitchOf(event, name));
        expect(event.struck.map((note) => note.pitch), `${event.label} #${index}`).toEqual(struckPitches);
      });
    }
  });

  it('uses only the clean timing rules (offsets on the right hand, the 0.2 gap, velocity 78)', () => {
    for (const { events } of GOLDEN.progressions) {
      events.forEach((event, index) => {
        const next = events[index + 1];
        const nextKept = new Set((next?.heldFromPrevious ?? []).map((name) => pitchOf(next!, name)));
        const leftPitches = event.leftHand.map((name) => pitchOf(event, name));
        for (const note of event.struck) {
          expect(event.expectedPitches, `${event.label}: ${note.name}`).toContain(note.pitch);
          expect(note.velocity, `${event.label}: ${note.name}`).toBe(78);
          if (leftPitches.includes(note.pitch)) {
            expect(note.offsetBeats, `${event.label}: ${note.name}`).toBe(0);
            const duration = nextKept.has(note.pitch)
              ? round2(event.durationBeats + next!.durationBeats - 0.2)
              : round2(event.durationBeats - 0.2);
            expect(note.durationBeats, `${event.label}: ${note.name}`).toBe(duration);
          } else {
            const rightIndex = event.rightHand.findIndex((name) => pitchOf(event, name) === note.pitch);
            expect(rightIndex, `${event.label}: ${note.name}`).toBeGreaterThanOrEqual(0);
            expect(note.offsetBeats, `${event.label}: ${note.name}`).toBe(round2(rightIndex * 0.02));
            expect(note.durationBeats, `${event.label}: ${note.name}`).toBe(round2((event.durationBeats - 0.2) - note.offsetBeats));
          }
        }
      });
    }
  });

  it('keeps a note that the next card holds down sounding until the end of that card (minus the 0.2 gap)', () => {
    for (const { events } of GOLDEN.progressions) {
      events.forEach((event, index) => {
        if (index === 0) return;
        const before = events[index - 1]!;
        for (const name of event.heldFromPrevious) {
          const pitch = pitchOf(event, name);
          const struck = before.struck.find((note) => note.pitch === pitch);
          expect(struck, `${event.label}: ${name} was not struck on the card before`).toBeDefined();
          expect(before.startBeat + struck!.offsetBeats + struck!.durationBeats, `${event.label}: ${name}`).toBeCloseTo(event.startBeat + event.durationBeats - 0.2, 6);
        }
      });
    }
  });

  for (const snapshot of GOLDEN.progressions) {
    it(`${snapshot.id}: every key moves the notes, the hands and the offsets by the same semitones`, () => {
      for (const shift of ORIGINAL_SHIFTS) {
        const cards = buildOriginal(snapshot.id, shift).cards;
        expect(cards).toHaveLength(snapshot.events.length);
        cards.forEach((card, index) => {
          const event = snapshot.events[index]!;
          expect(card.expected).toEqual(event.expectedPitches.map((pitch) => pitch + shift));
          expect(card.struck).toEqual(event.struck.map((note) => note.pitch + shift));
          expect(card.carried).toEqual(event.heldFromPrevious.map((name) => pitchOf(event, name) + shift));
          expect(card.left).toEqual(event.leftHand.map((name) => pitchOf(event, name) + shift));
          expect(card.right).toEqual(event.rightHand.map((name) => pitchOf(event, name) + shift));
          expect(card.startBeat).toBe(event.startBeat);
          expect(card.durationBeats).toBe(event.durationBeats);
          expect(card.offsets).toEqual(event.struck.map((note) => ({ pitch: note.pitch + shift, offsetBeats: note.offsetBeats, durationBeats: note.durationBeats, velocity: note.velocity })));
          expect(sorted(card.expected)).toEqual(sorted([...card.left, ...card.right]));
        });
      }
    });
  }
});
