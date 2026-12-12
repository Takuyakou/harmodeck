/** P27-01: the 5度圏 warm-up — 8 single notes, 7 diatonic chords and the I-IV-V7-I cadence (19 inputs in one pass). */
import { noteNamesOf, spellingOfSymbol } from "./chordSpelling";
import { spellPitchClass, formatNoteNameWithOctave, harmonyKeyName, COF_SCALE_DEGREE_LABELS } from "./spelling";
import type { CircleOfFifthsKeyRecord, HarmonyKey, HarmonyStepSpec, HarmonyJudgeStrictness, VoiceMotion } from "./types";
import { createVoiceLeadingSession, judgeVoiceLeading, startCard, type JudgeSpellingOptions, type VoiceLeadingSession } from "./voiceLeadingJudge";

export const COF_ORDER: readonly HarmonyKey[] = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
export const MAJOR_SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11, 12] as const;

/** P27-03: one key signature per wheel key — the badge (♯2), the altered notes and the one-line law. */
export interface CofKeySignature {
  /** 例: `調号なし`, `♯2`, `♭3`. */
  readonly sig: string;
  /** 例: `F♯, C♯`. Absent on C (no accidentals). */
  readonly detail?: string;
  /** 例: `Gから5度上へ。F♯ を引き継ぎ、第7音に新しい C♯ が増えます。` */
  readonly rule: string;
}

export const COF_KEY_SIGNATURES: Readonly<Record<HarmonyKey, CofKeySignature>> = {
  0: { sig: "調号なし", rule: "基準となるキー（白鍵のみ）。♯も♭もゼロから始めます。" },
  7: { sig: "♯1", detail: "F♯", rule: "Cから5度上へ。第7音（F）が半音上がって F♯ になります。" },
  2: { sig: "♯2", detail: "F♯, C♯", rule: "Gから5度上へ。F♯ を引き継ぎ、第7音に新しい C♯ が増えます。" },
  9: { sig: "♯3", detail: "F♯, C♯, G♯", rule: "Dから5度上へ。第7音に新しい G♯ が加わり ♯ が3つになります。" },
  4: { sig: "♯4", detail: "F♯, C♯, G♯, D♯", rule: "Aから5度上へ。第7音に新しい D♯ が加わり ♯ が4つになります。" },
  11: { sig: "♯5", detail: "F♯..A♯", rule: "Eから5度上へ。第7音に新しい A♯ が加わり ♯ が5つになります。" },
  6: { sig: "♯6", detail: "F♯..E♯", rule: "Bから5度上へ。第7音は F ではなく音名を1つずつ使うため E♯ と書きます。" },
  1: { sig: "♭5", detail: "B♭..G♭", rule: "A♭から5度下へ。第4音に新しい G♭ が加わり ♭ が5つになります。" },
  8: { sig: "♭4", detail: "B♭..D♭", rule: "E♭から5度下へ。第4音に新しい D♭ が加わり ♭ が4つになります。" },
  3: { sig: "♭3", detail: "B♭, E♭, A♭", rule: "B♭から5度下へ。第4音に新しい A♭ が加わり ♭ が3つになります。" },
  10: { sig: "♭2", detail: "B♭, E♭", rule: "Fから5度下へ。B♭ を引き継ぎ、第4音に新しい E♭ が増えます。" },
  5: { sig: "♭1", detail: "B♭", rule: "Cから5度下へ。第4音（B）が半音下がって B♭ になります。" },
};

const pc = (midi: number) => ((midi % 12) + 12) % 12;
const sorted = (notes: readonly number[]) => [...notes].sort((left, right) => left - right);
/** The key's own register for the guides (C 60, G 55, F 65, F♯ 66). */
const baseOf = (keyPc: HarmonyKey) => 60 + (keyPc >= 7 ? keyPc - 12 : keyPc);

function stepOf(input: {
  readonly degreeLabel: string;
  readonly chordSymbol: string;
  readonly notes: readonly number[];
  readonly requiredPcs: readonly number[];
  readonly forbiddenPcs?: readonly number[];
  readonly requiredBassPc?: number;
  readonly voiceMotions?: readonly VoiceMotion[];
  readonly hint: string;
}): HarmonyStepSpec {
  const notes = sorted(input.notes);
  return {
    degreeLabel: input.degreeLabel,
    chordSymbol: input.chordSymbol,
    lhNotes: [notes[0]!],
    rhNotes: notes.slice(1),
    requiredPcs: [...new Set(input.requiredPcs.map(pc))],
    optionalPcs: [],
    forbiddenPcs: [...new Set((input.forbiddenPcs ?? []).map(pc))],
    ...(input.requiredBassPc === undefined ? {} : { requiredBassPc: pc(input.requiredBassPc) }),
    expectedVoicing: notes,
    noteNames: noteNamesOf(notes, spellingOfSymbol(input.chordSymbol)),
    voiceMotions: input.voiceMotions ?? [],
    voiceHintOnMismatch: input.hint,
  };
}

/** Step 3: I - IV - V7 (5th omitted) - I; the V7's 7th is always a semitone above the landing I's 3rd. */
export function cofStep3Cadence(keyPc: HarmonyKey): HarmonyStepSpec[] {
  const b = baseOf(keyPc);
  const tonic = spellPitchClass(keyPc, keyPc);
  const context = { keyPc, tonality: "major" as const };
  const subdominant = spellPitchClass((keyPc + 5) % 12, context);
  const dominant = spellPitchClass((keyPc + 7) % 12, context);
  const iNotes = [b - 12, b, b + 4, b + 7];
  const ivNotes = [b - 7, b, b + 5, b + 9];
  const vNotes = [b - 5, b - 1, b + 5, b + 7];
  // P27-03-fix-2 F11: the hint names the chords' own notes (no key-table octave guess).
  const iNames = noteNamesOf(iNotes, spellingOfSymbol(tonic));
  const vNames = noteNamesOf(vNotes, spellingOfSymbol(`${dominant}7`));
  const commonName = iNames[1]!;
  const seventhName = vNames[2]!;
  const thirdName = iNames[2]!;
  const common = (from: readonly number[], to: readonly number[]): VoiceMotion[] =>
    to.map((toMidi, index) => ({ kind: from[index] === toMidi ? "common" : "resolve", fromMidi: from[index], toMidi }));
  return [
    stepOf({ degreeLabel: "I", chordSymbol: tonic, notes: iNotes, requiredPcs: [keyPc, keyPc + 4, keyPc + 7], requiredBassPc: keyPc, hint: `共通音（${commonName}）を残します` }),
    stepOf({ degreeLabel: "IV", chordSymbol: subdominant, notes: ivNotes, requiredPcs: [(keyPc + 5) % 12, (keyPc + 9) % 12, keyPc], requiredBassPc: (keyPc + 5) % 12, voiceMotions: common(iNotes, ivNotes), hint: "ベースの上行には上声を反行させます" }),
    stepOf({ degreeLabel: "V7", chordSymbol: `${dominant}7`, notes: vNotes, requiredPcs: [(keyPc + 7) % 12, (keyPc + 11) % 12, (keyPc + 5) % 12], forbiddenPcs: [(keyPc + 2) % 12], requiredBassPc: (keyPc + 7) % 12, voiceMotions: common(ivNotes, vNotes), hint: `第7音（${seventhName}）を半音下の ${thirdName} へ解決しましょう` }),
    stepOf({ degreeLabel: "I", chordSymbol: tonic, notes: iNotes, requiredPcs: [keyPc, keyPc + 4, keyPc + 7], requiredBassPc: keyPc, voiceMotions: common(vNotes, iNotes), hint: `第7音（${seventhName}）を半音下の ${thirdName} へ解決しましょう` }),
  ];
}

/** Step 2: the seven diatonic triads; the guide and the audition use the four-note (both hands) shape. */
export function cofStep2Chords(keyPc: HarmonyKey): HarmonyStepSpec[] {
  const b = baseOf(keyPc);
  const degrees = [
    { semitone: 0, quality: "maj" as const, label: "I" },
    { semitone: 2, quality: "min" as const, label: "ii" },
    { semitone: 4, quality: "min" as const, label: "iii" },
    { semitone: 5, quality: "maj" as const, label: "IV" },
    { semitone: 7, quality: "maj" as const, label: "V" },
    { semitone: 9, quality: "min" as const, label: "vi" },
    { semitone: 11, quality: "dim" as const, label: "vii°" },
  ];
  return degrees.map((degree) => {
    const root = b + degree.semitone;
    const third = root + (degree.quality === "maj" ? 4 : 3);
    const fifth = root + (degree.quality === "dim" ? 6 : 7);
    const rootName = spellPitchClass(pc(root), keyPc);
    const suffix = degree.quality === "maj" ? "" : degree.quality === "min" ? "m" : "dim";
    return stepOf({
      degreeLabel: degree.label,
      chordSymbol: `${rootName}${suffix}`,
      notes: [root - 12, root, third, fifth],
      requiredPcs: [pc(root), pc(third), pc(fifth)],
      requiredBassPc: pc(root),
      hint: "最低音をルートに合わせます",
    });
  });
}

/** Step 1 standard fingerings (display only; the judgement ignores them). */
export type CofFingeringHand = "right" | "left";
export const COF_SCALE_FINGERINGS: Record<HarmonyKey, { readonly right: readonly [number, number, number, number, number, number, number, number]; readonly left: readonly [number, number, number, number, number, number, number, number] }> = {
  0: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  7: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  2: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  9: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  4: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  11: { right: [1, 2, 3, 1, 2, 3, 4, 5], left: [4, 3, 2, 1, 4, 3, 2, 1] },
  5: { right: [1, 2, 3, 4, 1, 2, 3, 4], left: [5, 4, 3, 2, 1, 3, 2, 1] },
  6: { right: [2, 3, 4, 1, 2, 3, 1, 2], left: [4, 3, 2, 1, 3, 2, 1, 4] },
  1: { right: [2, 3, 1, 2, 3, 4, 1, 2], left: [3, 2, 1, 4, 3, 2, 1, 3] },
  8: { right: [3, 4, 1, 2, 3, 1, 2, 3], left: [3, 2, 1, 4, 3, 2, 1, 3] },
  3: { right: [3, 1, 2, 3, 4, 1, 2, 3], left: [3, 2, 1, 4, 3, 2, 1, 3] },
  10: { right: [2, 1, 2, 3, 1, 2, 3, 4], left: [3, 2, 1, 4, 3, 2, 1, 2] },
};

/**
 * V410-01: Step 3 (I – IV – V7 – I) left-hand bass fingering, in fifths position. When V is a white key the thumb
 * takes it; when V is black the thumb stays off it and L3 → L2 walk down to the black key.
 */
const WHITE_V_KEYS = new Set<HarmonyKey>([0, 7, 2, 9, 4, 5, 10]);
export const COF_CADENCE_BASS_FINGERINGS: Record<HarmonyKey, readonly [number, number, number, number]> = Object.fromEntries(
  COF_ORDER.map((key) => [key, WHITE_V_KEYS.has(key) ? [5, 2, 1, 5] : [5, 3, 2, 5]]),
) as unknown as Record<HarmonyKey, readonly [number, number, number, number]>;

/** Step 2: the key's standard scale left hand, one finger for each of the seven triads' bass notes. */
export function cofStep2BassFinger(key: HarmonyKey, index: number): number {
  return COF_SCALE_FINGERINGS[key].left.slice(0, 7)[index] ?? 1;
}

/** Step 3: the fifths-position bass finger of the chord at `index`. */
export function cofStep3BassFinger(key: HarmonyKey, index: number): number {
  return COF_CADENCE_BASS_FINGERINGS[key][index] ?? 1;
}

export function cofScaleFingerLabels(keyPc: HarmonyKey, rootMidi: number, hand: CofFingeringHand): ReadonlyMap<number, string> {
  const fingers = COF_SCALE_FINGERINGS[keyPc][hand];
  const labels = new Map<number, string>();
  MAJOR_SCALE_STEPS.forEach((step, index) => labels.set(rootMidi + step, String(fingers[index])));
  return labels;
}

export interface CofSession {
  readonly key: HarmonyKey;
  readonly sessionId: string;
  step: 1 | 2 | 3;
  subIndex: number;
  scaleRootMidi?: number;
  sessionEligible: boolean;
  recordedSessionId?: string;
  readonly voice: VoiceLeadingSession;
}

export function startCofSession(key: HarmonyKey, sessionId: string): CofSession {
  return { key, sessionId, step: 1, subIndex: 0, sessionEligible: true, voice: createVoiceLeadingSession() };
}

/** 「ここから部分練習」: the screen starts at another step and the pass no longer counts. */
export function startCofPartial(session: CofSession, step: 1 | 2 | 3): void {
  session.step = step;
  session.subIndex = 0;
  session.sessionEligible = false;
  // V434-R1 H-34: a retry starts from a fresh octave; the old tonic must not decide the next scale.
  session.scaleRootMidi = undefined;
  session.voice.phraseOctaveShift = undefined;
  startCard(session.voice, []);
}

export interface CofResult {
  readonly status: "pass" | "wrong" | "waiting" | "complete";
  readonly advance: boolean;
  readonly message?: string;
  readonly hint?: string;
}

export function cofStep1Guide(session: CofSession): readonly number[] {
  const root = session.scaleRootMidi ?? baseOf(session.key);
  return MAJOR_SCALE_STEPS.map((step) => root + step);
}

/** Step 1: the first played tonic sets the octave; the next seven notes follow one at a time. */
export function judgeCofStep1(session: CofSession, midi: number, options: JudgeSpellingOptions = {}): CofResult {
  if (session.step !== 1) return { status: "waiting", advance: false };
  const spelling = { keyPc: session.key, tonality: "major" as const, ...options };
  if (session.scaleRootMidi === undefined) {
    if (pc(midi) !== session.key) {
      return { status: "wrong", advance: false, message: `最初は主音 ${harmonyKeyName(session.key)} を弾きます` };
    }
    // V434-R1 H-34: an octave that leaves no room for the seventh degree (root + 11) soft-locks the step.
    if (midi > 115) {
      return { status: "wrong", advance: false, message: "もっと低いオクターブで主音を弾いてください" };
    }
    session.scaleRootMidi = midi;
    session.subIndex = 1;
    return { status: "pass", advance: true };
  }
  const expected = session.scaleRootMidi + MAJOR_SCALE_STEPS[session.subIndex]!;
  if (midi !== expected) {
    const degree = COF_SCALE_DEGREE_LABELS[session.subIndex]!;
    return { status: "wrong", advance: false, message: `このキーの調号に注意！${degree}は ${formatNoteNameWithOctave(expected, spelling)} です` };
  }
  session.subIndex += 1;
  if (session.subIndex >= 8) {
    session.step = 2;
    session.subIndex = 0;
  }
  return { status: "pass", advance: true };
}

/** Step 2: a chord is accepted with the four-note guide or the right hand's three-note shape, but only over the root. */
export function judgeCofStep2(session: CofSession, heldMidis: readonly number[]): CofResult {
  if (session.step !== 2) return { status: "waiting", advance: false };
  const chord = cofStep2Chords(session.key)[session.subIndex]!;
  const held = [...new Set(heldMidis)];
  if (!held.length) return { status: "waiting", advance: false };
  const allowed = new Set(chord.requiredPcs);
  const extras = held.filter((note) => !allowed.has(pc(note)));
  if (extras.length) return { status: "wrong", advance: false, message: `余分な音 ${formatNoteNameWithOctave(extras[0]!, { keyPc: session.key, tonality: "major" })} があります` };
  const missing = chord.requiredPcs.find((required) => !held.some((note) => pc(note) === required));
  if (missing !== undefined) return { status: "wrong", advance: false, message: "和音の構成音が足りません" };
  if (chord.requiredBassPc !== undefined && pc(Math.min(...held)) !== chord.requiredBassPc) {
    return { status: "wrong", advance: false, message: "最低音をルートにしてください" };
  }
  session.subIndex += 1;
  if (session.subIndex >= 7) {
    session.step = 3;
    session.subIndex = 0;
    session.voice.phraseOctaveShift = undefined;
    startCard(session.voice, []);
  }
  return { status: "pass", advance: true };
}

/** Step 3: the shared voice-leading judge; the default strictness is コード一致. */
export function judgeCofStep3(session: CofSession, heldMidis: readonly number[], strictness: HarmonyJudgeStrictness = "chord-match", nowMs: number = Date.now(), options: JudgeSpellingOptions = {}): CofResult {
  if (session.step !== 3 || session.subIndex >= 4) return { status: "waiting", advance: false };
  const step = cofStep3Cadence(session.key)[session.subIndex]!;
  const result = judgeVoiceLeading(session.voice, step, heldMidis, strictness, nowMs, { keyPc: session.key, tonality: "major", ...options });
  if (result.advance) {
    session.subIndex += 1;
    if (session.subIndex >= 4) {
      session.subIndex = 4;
      return { status: "complete", advance: true, ...(result.hint === undefined ? {} : { hint: result.hint }) };
    }
    // V432-R G-1: the keys still held belong to the chord just passed (forgiven for SETTLE_MS in the next one).
    startCard(session.voice, heldMidis);
  }
  return {
    status: result.status === "pass" || result.status === "pass-with-hint" ? "pass" : result.status === "wrong" ? "wrong" : result.status === "waiting" ? "waiting" : "waiting",
    advance: result.advance,
    ...(result.message === undefined ? {} : { message: result.message }),
    ...(result.hint === undefined ? {} : { hint: result.hint }),
  };
}

/** Only a 19-input pass that began at Step 1 can be recorded; the first return wins and a second is refused. */
export function cofCompletion(session: CofSession, at: string = new Date().toISOString()): { sessionId: string; key: HarmonyKey; at: string } | undefined {
  if (!session.sessionEligible || session.step !== 3 || session.subIndex < 4 || session.recordedSessionId === session.sessionId) return undefined;
  session.recordedSessionId = session.sessionId;
  return { sessionId: session.sessionId, key: session.key, at };
}

export type CofFreshness = "fresh" | "stale" | "none";

export function cofKeyFreshness(record: CircleOfFifthsKeyRecord | undefined, now: number = Date.now()): CofFreshness {
  if (!record || record.count === 0 || record.lastPracticedAt === undefined) return "none";
  const at = Date.parse(record.lastPracticedAt);
  if (!Number.isFinite(at)) return "none";
  const days = Math.floor((now - at) / 86_400_000);
  return days <= 7 ? "fresh" : "stale";
}

export const COF_FRESHNESS_MARK: Record<CofFreshness, string> = { fresh: "◎", stale: "↻", none: "・" };

/** The first never-practised key in wheel order, else the least recently practised (ties keep wheel order). */
export function recommendedCofKey(records: Readonly<Record<string, CircleOfFifthsKeyRecord>>): HarmonyKey {
  for (const key of COF_ORDER) if ((records[String(key)]?.count ?? 0) === 0) return key;
  let oldest: HarmonyKey = COF_ORDER[0]!;
  let oldestAt = Number.POSITIVE_INFINITY;
  for (const key of COF_ORDER) {
    const at = Date.parse(records[String(key)]?.lastPracticedAt ?? "");
    if (Number.isFinite(at) && at < oldestAt) {
      oldest = key;
      oldestAt = at;
    }
  }
  return oldest;
}
