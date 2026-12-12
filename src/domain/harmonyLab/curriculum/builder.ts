/**
 * P27-03: the shared curriculum builder. Each drill writes its four-voice steps once, in one base key, as absolute
 * MIDI; this module transposes them to every key, derives the judgement contract and generates the key-aware
 * `motionBadge`. Tracks 1–4 all go through it, so a drill only ever carries music, never transposition rules.
 */
import { noteNamesOf, spellStepNote, type StepSpelling } from "../chordSpelling";
import { cNotesOf, renderKeyText } from "../keyText";
import { spellPitchClass, spellPitchClassWithHint } from "../spelling";
import { bassForTonic } from "../keys";
import type {
  CompareExample, HarmonyDrillMeta, HarmonyKey, HarmonyStepSpec, HarmonyTonality, HarmonyUnitMeta,
} from "../types";

const pc = (value: number) => ((value % 12) + 12) % 12;

/** The three motion colours the UI paints (解決 / 共通音 / 反行). */
export type HarmonyMotionKind = "resolve" | "common" | "contrary";

/**
 * A voice move to advertise on the chord card. Both MIDI numbers are written in the drill's base key; the badge text
 * is generated per key, so `F4 ↓ E4` becomes `C5 ↓ B4` in G major without a second data definition.
 */
export interface RawMotion {
  readonly kind: HarmonyMotionKind;
  readonly fromMidi?: number;
  readonly toMidi: number;
  /** Overrides the default word (共通音 / 反行 / 解決). */
  readonly labelPrefix?: string;
}

/** One chord of a drill, before transposition. */
export interface RawStep {
  readonly degreeLabel: string;
  /** 4 voices (a 5-note tension chord may give 5; see `lhCount`). Absolute MIDI in the drill's base key. */
  readonly notes: readonly number[];
  /** How many of `notes` the left (bass) hand takes; defaults to 1. */
  readonly lhCount?: number;
  readonly rootPc: number;
  readonly suffix: string;
  /** Defaults to the step's own pitch classes. */
  readonly requiredPcs?: readonly number[];
  /** Extra allowed pitch classes (the 6th of `I6`, the 5th of a complete voicing, …). */
  readonly optionalPcs?: readonly number[];
  readonly forbiddenPcs?: readonly number[];
  /** The lowest note's pitch class; defaults to the chord root. */
  readonly bassPc?: number;
  /** For slash chords in the examples (a pedal or a passing bass that is not the chord root). */
  readonly slashBassPc?: number;
  readonly requiresFreshStrike?: boolean;
  /** Pins the root's accidental (`D♯dim7`, `D♭7♯9`) instead of following the key signature. */
  readonly rootSpellHint?: "sharp" | "flat";
  /**
   * P27-03-fix-2 F5: writes the root in the major key this many semitones from the practice key (a chord borrowed from
   * the key a semitone below keeps that key's letters: C's C♯m9 stays C♯, never D♭m9).
   */
  readonly spellKeyShift?: number;
  /**
   * P27-03-fix-2 F6b: the pitch class of an upper triad's root (a two-triad voicing). `toStep` writes the triad root's
   * name from the chord's own letters and every triad note counts its letter from that root.
   */
  readonly upperTriadRootPc?: number;
  /** Generates `motionBadge` from a real voice move. */
  readonly motion?: RawMotion;
  /** A static badge (例: `上声固定`) for a move that has no single from/to pair. */
  readonly motionLabel?: string;
  /** The colour used with `motionLabel`. */
  readonly motionKind?: HarmonyMotionKind;
  readonly hint: string;
}

export interface RawExample {
  readonly id: CompareExample["id"];
  readonly title: string;
  readonly steps: readonly RawStep[];
  readonly stepDurationsMs?: readonly number[];
}

export interface RawDrill {
  readonly meta: HarmonyDrillMeta;
  readonly baseKey: HarmonyKey;
  readonly steps: readonly RawStep[];
  readonly examples: readonly RawExample[];
  /** V410-01: move the whole phrase's bass by an octave where needed, so a descending line never jumps. */
  readonly bassEnvelope?: "phrase";
}

export interface RawUnit {
  readonly meta: Omit<HarmonyUnitMeta, "drills">;
  readonly drills: readonly RawDrill[];
}

/** The drill at one key: the generated steps, the generated examples and the invariant metadata. */
export interface DrillSpec {
  readonly unit: HarmonyUnitMeta;
  readonly meta: HarmonyDrillMeta;
  readonly steps: readonly HarmonyStepSpec[];
  readonly examples: readonly CompareExample[];
  readonly defaultKeys: readonly HarmonyKey[];
  readonly tonality: HarmonyTonality;
  readonly principle: string;
}

function motionBadgeOf(
  raw: RawStep,
  finalOf: (midi: number) => number,
  spelling: StepSpelling,
  current: { readonly notes: readonly number[]; readonly noteNames: readonly string[] },
  previous: HarmonyStepSpec | undefined,
): { motionBadge: string; motionKind: HarmonyMotionKind } | undefined {
  const motion = raw.motion;
  if (motion === undefined) {
    if (raw.motionLabel === undefined) return undefined;
    return { motionBadge: raw.motionLabel, motionKind: raw.motionKind ?? "resolve" };
  }
  const nameIn = (voicing: { readonly notes: readonly number[]; readonly noteNames: readonly string[] } | undefined, midi: number) => {
    const index = voicing?.notes.indexOf(midi) ?? -1;
    return index >= 0 ? voicing!.noteNames[index] : undefined;
  };
  const toMidi = finalOf(motion.toMidi);
  const toName = nameIn(current, toMidi) ?? spellStepNote(toMidi, spelling, false);
  if (motion.kind === "common") {
    return { motionBadge: `${motion.labelPrefix ?? "共通音"} ${toName}`, motionKind: "common" };
  }
  if (motion.fromMidi === undefined) {
    const word = motion.labelPrefix ?? (motion.kind === "contrary" ? "反行" : "解決");
    return { motionBadge: `${word} ${toName}`, motionKind: motion.kind };
  }
  // P27-03-fix-2 F3: "from" reads the previous chord's own spelling, "to" this chord's; a note neither owns keeps this
  // chord's letters.
  const fromMidi = finalOf(motion.fromMidi);
  const fromName = nameIn(previous === undefined ? undefined : { notes: previous.expectedVoicing, noteNames: previous.noteNames }, fromMidi)
    ?? spellStepNote(fromMidi, spelling, false);
  const arrow = motion.kind === "contrary" ? "→" : toMidi < fromMidi ? "↓" : "↑";
  return { motionBadge: `${fromName} ${arrow} ${toName}`, motionKind: motion.kind };
}

/**
 * One raw step at one key. Every number is shifted by the same delta, so the voicing's intervals never change.
 * P27-03-fix-2 F1: a chord whose lowest note would fall below 40 lifts only the left hand's notes by an octave
 * (the lead measured all 56 drills × 12 keys: the lifted left hand never reaches the right hand).
 * P27-03-fix-2 F3: `noteNames` spells each note from the chord's own written root; `previous` feeds the motion badge.
 */
export function toStep(
  raw: RawStep,
  keyPc: HarmonyKey,
  tonality: HarmonyTonality,
  delta: number,
  previous?: HarmonyStepSpec,
  bassOffset = 0,
): HarmonyStepSpec {
  const shifted = raw.notes.map((note) => note + delta).sort((left, right) => left - right);
  const lhCount = raw.lhCount ?? 1;
  const lift = bassOffset === 0 && shifted[0]! < 40;
  const bassShift = (lift ? 12 : 0) + bassOffset;
  const notes = shifted.map((note, index) => (index < lhCount ? note + bassShift : note));
  const shiftedBass = new Map<number, number>();
  if (bassShift !== 0) shifted.slice(0, lhCount).forEach((note, index) => shiftedBass.set(note, notes[index]!));
  const finalOf = (midi: number) => shiftedBass.get(midi + delta) ?? midi + delta;
  const shiftPc = (value: number) => pc(value + delta);
  const root = shiftPc(raw.rootPc);
  const bass = shiftPc(raw.bassPc ?? raw.rootPc);
  const slash = raw.slashBassPc === undefined ? undefined : shiftPc(raw.slashBassPc);
  // V434-R1 H-31: a slash bass that the written voicing does not actually put in the bass is a data mistake.
  if (slash !== undefined && notes.length > 0 && pc(notes[0]!) !== slash) {
    throw new Error(`Slash bass ${slash} does not match the lowest note ${notes[0]} in ${raw.degreeLabel}.`);
  }
  const context = { keyPc, tonality } as const;
  // F5: a chord borrowed from the key a semitone below writes its root in that key's major letters.
  const rootContext = raw.spellKeyShift === undefined
    ? context
    : { keyPc: pc(keyPc + raw.spellKeyShift) as HarmonyKey, tonality: "major" as const };
  const rootSpelling: StepSpelling = {
    rootName: spellPitchClassWithHint(root, rootContext, raw.rootSpellHint),
    suffix: raw.suffix,
    ...(slash === undefined ? {} : { slashName: spellPitchClass(slash, context) }),
  };
  // F6b: an upper triad's own root is spelled from the chord's letters, then its notes count from that root.
  const triadPc = raw.upperTriadRootPc === undefined ? undefined : pc(raw.upperTriadRootPc + delta);
  const triadMidi = triadPc === undefined ? undefined
    : notes.find((note) => pc(note) === triadPc) ?? 60 + triadPc;
  const upperTriadName = triadMidi === undefined ? undefined : spellStepNote(triadMidi, rootSpelling, false).replace(/-?\d+$/, "");
  const spelling: StepSpelling = {
    ...rootSpelling,
    ...(upperTriadName === undefined ? {} : { upperTriadName }),
  };
  const symbol = `${spelling.rootName}${raw.suffix}${spelling.slashName === undefined ? "" : `/${spelling.slashName}`}`;
  const noteNames = noteNamesOf(notes, spelling);
  const notePcs = [...new Set(notes.map(pc))];
  const requiredPcs = raw.requiredPcs === undefined ? notePcs : [...new Set(raw.requiredPcs.map(shiftPc))];
  // Anything the voicing sounds but the drill does not require is still allowed: the judge must never see it as extra.
  const optionalPcs = [...new Set([...(raw.optionalPcs ?? []).map(shiftPc), ...notePcs.filter((value) => !requiredPcs.includes(value))])];
  const motion = motionBadgeOf(raw, finalOf, spelling, { notes, noteNames }, previous);
  return {
    degreeLabel: raw.degreeLabel,
    chordSymbol: symbol,
    lhNotes: notes.slice(0, lhCount),
    rhNotes: notes.slice(lhCount),
    requiredPcs,
    optionalPcs,
    forbiddenPcs: [...new Set((raw.forbiddenPcs ?? []).map(shiftPc))],
    requiredBassPc: bass,
    expectedVoicing: notes,
    noteNames,
    voiceMotions: [],
    ...(raw.requiresFreshStrike ? { requiresFreshStrike: true } : {}),
    ...(motion === undefined ? {} : { motionBadge: motion.motionBadge, motionKind: motion.motionKind }),
    // P27-03-fix-2 F4: the words name their notes/chords through tokens and are written in the key being shown.
    voiceHintOnMismatch: renderKeyText(raw.hint, {
      keyPc,
      tonality,
      chordSymbol: symbol,
      cNotes: cNotesOf(raw.notes, delta, keyPc),
      noteNames,
      ...(previous === undefined ? {} : { previousNotes: previous.expectedVoicing, previousNoteNames: previous.noteNames }),
    }),
  };
}

/** A run of raw steps at one key; each chord sees the one before it (the motion badge's "から"). */
function stepsOf(raw: readonly RawStep[], key: HarmonyKey, tonality: HarmonyTonality, delta: number, bassOffset = 0): HarmonyStepSpec[] {
  const steps: HarmonyStepSpec[] = [];
  for (const step of raw) steps.push(toStep(step, key, tonality, delta, steps[steps.length - 1], bassOffset));
  return steps;
}

/** V410-01: the octave that keeps the whole phrase's bass between 40 and 62 (0 when it already is). */
function phraseBassOffset(raw: readonly RawStep[], delta: number): number {
  const basses = raw.flatMap((step) => step.notes.slice(0, step.lhCount ?? 1).map((note) => note + delta));
  if (!basses.length) return 0;
  for (const offset of [0, 12, -12]) {
    if (basses.every((bass) => bass + offset >= 40 && bass + offset <= 62)) return offset;
  }
  return 0;
}

function specOf(unit: RawUnit, raw: RawDrill, key?: HarmonyKey): DrillSpec {
  const target = key ?? raw.meta.defaultKeys[0]!;
  const delta = bassForTonic(target) - bassForTonic(raw.baseKey);
  const tonality = raw.meta.tonality;
  const phrase = raw.bassEnvelope === "phrase";
  return {
    unit: { ...unit.meta, drills: unit.drills.map((drill) => drill.meta) },
    meta: raw.meta,
    steps: stepsOf(raw.steps, target, tonality, delta, phrase ? phraseBassOffset(raw.steps, delta) : 0),
    examples: raw.examples.map((example) => {
      const exampleSteps = stepsOf(example.steps, target, tonality, delta, phrase ? phraseBassOffset(example.steps, delta) : 0);
      const cNotes = example.steps.flatMap((step) => cNotesOf(step.notes, delta, target));
      const noteNames = exampleSteps.flatMap((step) => [...step.noteNames]);
      return {
        id: example.id,
        title: renderKeyText(example.title, {
          keyPc: target,
          tonality,
          ...(exampleSteps[0] === undefined ? {} : { chordSymbol: exampleSteps[0].chordSymbol }),
          cNotes,
          noteNames,
        }),
        steps: exampleSteps,
        ...(example.stepDurationsMs === undefined ? {} : { stepDurationsMs: example.stepDurationsMs }),
      };
    }),
    defaultKeys: raw.meta.defaultKeys,
    tonality,
    principle: raw.meta.principle,
  };
}

/** The lookups a track module and (later) the all-units catalog need; the raw data stays private to the track. */
export interface TrackCurriculum {
  readonly units: readonly RawUnit[];
  getUnits(): readonly HarmonyUnitMeta[];
  getUnit(unitId: string): HarmonyUnitMeta | undefined;
  getDrillMeta(unitId: string, drillId: string): HarmonyDrillMeta | undefined;
  allDrills(): readonly HarmonyDrillMeta[];
  findDrill(unitId: string, drillId: string): RawDrill | undefined;
  getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined;
}

export function createTrackCurriculum(units: readonly RawUnit[]): TrackCurriculum {
  const unitIndex = new Map(units.map((unit) => [unit.meta.unitId, unit]));
  const drillIndex = new Map<string, RawDrill>();
  for (const unit of units) for (const drill of unit.drills) drillIndex.set(`${drill.meta.unitId}:${drill.meta.drillId}`, drill);
  return {
    units,
    getUnits: () => units.map((unit) => ({ ...unit.meta, drills: unit.drills.map((drill) => drill.meta) })),
    getUnit: (unitId) => {
      const unit = unitIndex.get(unitId);
      return unit === undefined ? undefined : { ...unit.meta, drills: unit.drills.map((drill) => drill.meta) };
    },
    getDrillMeta: (unitId, drillId) => drillIndex.get(`${unitId}:${drillId}`)?.meta,
    allDrills: () => units.flatMap((unit) => unit.drills.map((drill) => drill.meta)),
    findDrill: (unitId, drillId) => drillIndex.get(`${unitId}:${drillId}`),
    getDrillSpec: (unitId, drillId, key) => {
      const raw = drillIndex.get(`${unitId}:${drillId}`);
      const unit = unitIndex.get(unitId);
      return raw === undefined || unit === undefined ? undefined : specOf(unit, raw, key);
    },
  };
}

/** The drill at one key, for a module that owns its own tables. */
export function buildDrillSpec(units: readonly RawUnit[], unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  const unit = units.find((entry) => entry.meta.unitId === unitId);
  const raw = unit?.drills.find((drill) => drill.meta.drillId === drillId);
  return unit === undefined || raw === undefined ? undefined : specOf(unit, raw, key);
}

/** `root + 7` as a forbidden list: every dominant 7th drill that omits its 5th forbids exactly that pitch class. */
export function omittedFifth(rootPc: number): readonly number[] {
  return [pc(rootPc + 7)];
}

/** A copy of `step` that advertises one voice move (`motionBadge`). */
export function withMotion(step: RawStep, motion: RawMotion): RawStep {
  return { ...step, motion };
}
