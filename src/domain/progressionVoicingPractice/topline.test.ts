/**
 * TL-01: 「トップライン」 hard checks (the lead's review, 2026-12-01).
 * 35 chord types × 12 roots × 4 basses (none, /3rd, /2nd, /♭7th) × 4 part combinations: every chord gets a placement,
 * every candidate passes the four hard rules, nothing falls back, and テンションを足す always carries its tension.
 */
import { describe, expect, it } from "vitest";
import { parseExtendedTextChordLabel } from "../extendedTextProgression";
import { recChordOf, SEMI } from "../voicingShapes";
import { parseVoicingLoopShapeOptions } from "../voicingShapes/loopShape";
import { parseStoredShapeOptions } from "../voicingShapes/shapeIds";
import { generateToplineCandidates, optimizeToplineChords, toplinePlacementOk, toplineSafeTension } from "./topline";
import { resolveProgressionPracticeVoicings } from "./voicingResolution";
import type { ProgressionVoicingPracticeSnapshot } from "./types";

const SUFFIXES = ["", "m", "dim", "aug", "sus4", "sus2", "6", "m6", "7", "maj7", "m7", "m7b5", "dim7", "mMaj7", "7sus4", "add9",
  "madd9", "9", "maj9", "m9", "11", "m11", "13", "maj13", "7b9", "7#9", "7#11", "7b13", "7alt", "69", "7#5", "aug7", "m7b9", "maj7#11", "6/9"];
const ROOTS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const BASS_OFFSETS = [0, 4, 2, 10];
const PARTS = [
  { tension: false, spread: false }, { tension: true, spread: false },
  { tension: false, spread: true }, { tension: true, spread: true },
] as const;
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const chord = (label: string) => {
  const parsed = parseExtendedTextChordLabel(label);
  if (!parsed) throw new Error(`cannot read ${label}`);
  return parsed;
};

describe("TL-01 topline candidates", () => {
  it("every chord type, key, bass and part combination passes the hard rules without a fallback", () => {
    const problems: string[] = [];
    let checked = 0;
    for (const suffix of SUFFIXES) for (const [rootIndex, root] of ROOTS.entries()) for (const offset of BASS_OFFSETS) {
      const label = `${root}${suffix}${offset === 0 ? "" : `/${ROOTS[(rootIndex + offset) % 12]}`}`;
      const symbol = chord(label);
      for (const parts of PARTS) {
        const tag = `${label}${parts.tension ? " +T" : ""}${parts.spread ? " +S" : ""}`;
        const candidates = generateToplineCandidates(symbol, parts);
        checked += 1;
        if (candidates.length === 0) { problems.push(`${tag}: none`); continue; }
        if (candidates.length > 28) problems.push(`${tag}: ${candidates.length} candidates`);
        for (const candidate of candidates) {
          if (!toplinePlacementOk(symbol, candidate.left, candidate.right)) problems.push(`${tag}: ${candidate.allNotes.join(",")} breaks a rule`);
          if (candidate.fellBack) problems.push(`${tag}: fell back`);
          if (candidate.topNote !== Math.max(...candidate.allNotes)) problems.push(`${tag}: top is not the highest note`);
        }
        const tension = parts.tension ? toplineSafeTension(symbol) : undefined;
        if (tension !== undefined) {
          const pc = (symbol.root + SEMI[tension]!) % 12;
          for (const candidate of candidates) {
            if (candidate.addedTension !== tension || !candidate.allNotes.some((n) => n % 12 === pc)) problems.push(`${tag}: no ${tension}`);
          }
        }
        if (!parts.tension) for (const candidate of candidates) if (candidate.addedTension !== undefined) problems.push(`${tag}: added a tension`);
      }
    }
    expect(checked).toBe(35 * 12 * 4 * 4);
    expect(problems).toEqual([]);
  });

  it("広げる: R+5 for a perfect fifth, R+7th for ♭5/♯5/alt/♭13 (never R+♭5), the root alone without a seventh", () => {
    for (const root of ROOTS) {
      for (const candidate of generateToplineCandidates(chord(`${root}m7`), { tension: false, spread: true })) {
        expect(candidate.left.length).toBe(2);
        expect(candidate.left[1]! - candidate.left[0]!).toBe(7);
      }
      for (const suffix of ["m7b5", "7#5", "7b13", "7alt", "dim7"]) {
        const symbol = chord(`${root}${suffix}`);
        const seventh = SEMI[recChordOf(symbol).T7!]!;
        for (const candidate of generateToplineCandidates(symbol, { tension: false, spread: true })) {
          expect(candidate.left.length, `${root}${suffix}`).toBe(2);
          expect(candidate.left[1]! - candidate.left[0]!, `${root}${suffix}`).toBe(seventh);
        }
      }
      for (const suffix of ["dim", "aug"]) {
        for (const candidate of generateToplineCandidates(chord(`${root}${suffix}`), { tension: false, spread: true })) {
          expect(candidate.left.length, `${root}${suffix}`).toBe(1);
        }
      }
    }
  });

  it("keeps the design memo's top lines (no parts) for the eight progressions", () => {
    const tops = (labels: readonly string[]) => optimizeToplineChords(labels.map(chord), { tension: false, spread: false })
      .map((candidate) => noteName(candidate!.topNote)).join(" ");
    expect(tops(["Dm7", "G7", "Cmaj7"])).toBe("C5 B4 B4");
    expect(tops(["C", "G7", "Am", "F"])).toBe("G4 G4 A4 A4");
    expect(tops(["Fmaj7", "G7", "Em7", "Am7"])).toBe("C5 D5 D5 C5");
    expect(tops(["Fmaj7", "E7", "Am7", "Gm7", "C7", "Fmaj7", "Bm7b5", "E7"])).toBe("A4 A♭4 G4 G4 G4 A4 A4 A♭4");
    expect(tops(["Am7", "Dm7", "G7", "Cmaj7", "Fmaj7", "Bm7b5", "E7", "Am7"])).toBe("A4 A4 G4 G4 A4 A4 A♭4 A4");
    expect(tops(["C", "G/B", "Am", "Em/G", "F", "C/E", "Dm7", "G7"])).toBe("C5 B4 C5 B4 C5 C5 C5 B4");
    expect(tops(["Cmaj7", "A7", "Dm7", "G7"])).toBe("B4 D♭5 C5 B4");
    expect(tops(["Dmaj7", "Dm7", "C#m7", "Eadd9/F#", "C7", "Bm7", "Dadd9/E", "Gmaj9/A"])).toBe("A4 A4 A♭4 A♭4 B♭4 A4 A4 A4");
  });

  it("テンションを足す puts the tension in every chord that has one (2-5-1: Dm7 carries E)", () => {
    const line = optimizeToplineChords(["Dm7", "G7", "Cmaj7"].map(chord), { tension: true, spread: false });
    expect(line[0]!.allNotes.some((n) => n % 12 === 4)).toBe(true);
    for (const candidate of line) expect(candidate!.addedTension).toBeDefined();
  });

  it("128 chords stay fast for every part combination", () => {
    const loop = ["Dm7", "G7", "Cmaj7", "Am7", "Fmaj7", "Bm7b5", "E7", "Am7"];
    const chords = Array.from({ length: 128 }, (_, index) => chord(loop[index % loop.length]!));
    for (const parts of PARTS) {
      const started = performance.now();
      const line = optimizeToplineChords(chords, parts);
      expect(line).toHaveLength(128);
      expect(line.every((candidate) => candidate !== undefined)).toBe(true);
      expect(performance.now() - started).toBeLessThan(1500);
    }
  });
});

describe("TL-01 Voicing Loop wiring", () => {
  const snapshot = (labels: readonly string[]): ProgressionVoicingPracticeSnapshot => ({
    version: 1, fingerprint: "topline-test", source: { kind: "vault", reference: { ideaId: "i", blockId: "b" } },
    selection: "basic-full", bpm: 100, meter: { numerator: 4, denominator: 4 }, lengthBeats: labels.length * 4,
    events: labels.map((label, index) => {
      const c = chord(label);
      return { id: `e${index}`, startBeat: index * 4, durationBeats: 4, chord: {
        root: c.root, quality: c.quality, tensions: [...c.tensions], ...(c.altered ? { altered: true } : {}),
        ...(c.omissions?.length ? { omissions: [...c.omissions] } : {}), ...(c.bass !== undefined ? { bass: c.bass } : {}), label: c.label } };
    }),
    spans: labels.map((_, index) => ({ kind: "chord" as const, eventIndex: index, startBeat: index * 4, durationBeats: 4 })),
  });

  it("resolves 「トップライン」 with both hands and the added tension, ignoring なめらかにつなぐ", () => {
    const labels = ["Dm7", "G7", "Cmaj7"];
    for (const smooth of [true, false]) {
      const plan = resolveProgressionPracticeVoicings(snapshot(labels), {
        lessonStudyCategory: "teacher", lessonProgressionOptimization: smooth,
        generatedShape: { shape: "topline", tension: true, spread: false, rootlessOrder: "auto" },
      });
      const expected = optimizeToplineChords(labels.map(chord), { tension: true, spread: false });
      plan.events.forEach((event, index) => {
        expect(event.status).toBe("SUPPORTED");
        if (event.status !== "SUPPORTED") return;
        expect([...event.voicing.midiNotes]).toEqual([...expected[index]!.allNotes]);
        expect([...event.voicing.leftHandNotes!]).toEqual([...expected[index]!.left]);
        expect([...event.voicing.rightHandNotes!]).toEqual([...expected[index]!.right]);
        expect([...event.voicing.addedColorDegrees]).toEqual([expected[index]!.addedTension]);
        expect(event.autoFallbackTitle).toBeUndefined();
      });
    }
  });

  it("only Voicing Loop's memory reads 「トップライン」; the shared parser answers 基本", () => {
    const raw = JSON.stringify({ shape: "topline", tension: true, spread: true, rootlessOrder: "B" });
    expect(parseVoicingLoopShapeOptions(raw)).toEqual({ shape: "topline", tension: true, spread: true, rootlessOrder: "auto" });
    expect(parseStoredShapeOptions(raw).shape).toBe("basic");
    expect(parseVoicingLoopShapeOptions(JSON.stringify({ shape: "shell", tension: true, spread: false, rootlessOrder: "auto" })))
      .toEqual({ shape: "shell", tension: true, spread: false, rootlessOrder: "auto" });
    expect(parseVoicingLoopShapeOptions("not json").shape).toBe("basic");
    expect(parseVoicingLoopShapeOptions(null).shape).toBe("basic");
  });
});
