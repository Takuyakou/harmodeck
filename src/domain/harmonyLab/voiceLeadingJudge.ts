/** P27-01: the Harmony Lab's own judgement contract and legato state machine (judgeChord is not used). */
import { formatNoteNameWithOctave, spellPitchClass } from "./spelling";
import type { HarmonyJudgeStrictness, HarmonyKey, HarmonyStepSpec, HarmonyTonality } from "./types";

export const SETTLE_MS = 220;

export interface VoiceLeadingSession {
  /** Fixed by the first chord that passes 声部どおり; the rest of the phrase may only use this shift. */
  phraseOctaveShift?: -12 | 0 | 12;
  readonly freshNoteOns: Set<number>;
  readonly carryOverNotes: Set<number>;
  extraSettlingStartMs?: number;
}

export type VoiceLeadingStatus = "waiting" | "settling" | "wrong" | "incomplete" | "voice-hint" | "pass-with-hint" | "pass";

export interface VoiceLeadingResult {
  readonly status: VoiceLeadingStatus;
  readonly advance: boolean;
  readonly hint?: string;
  readonly message?: string;
}

export interface JudgeSpellingOptions {
  readonly keyPc?: HarmonyKey;
  readonly tonality?: HarmonyTonality;
}

const pc = (midi: number) => ((midi % 12) + 12) % 12;
const same = (left: readonly number[], right: readonly number[]) => left.length === right.length && left.every((note, index) => note === right[index]);

export function createVoiceLeadingSession(): VoiceLeadingSession {
  return { freshNoteOns: new Set(), carryOverNotes: new Set() };
}

/** The card changed: snapshots the notes still physically held and clears the fresh-strike set. */
export function startCard(session: VoiceLeadingSession, heldMidis: readonly number[]): void {
  session.freshNoteOns.clear();
  session.carryOverNotes.clear();
  for (const note of heldMidis) session.carryOverNotes.add(note);
  session.extraSettlingStartMs = undefined;
}

export function noteOn(session: VoiceLeadingSession, midi: number): void {
  session.freshNoteOns.add(midi);
  session.carryOverNotes.delete(midi);
}

export function noteOff(session: VoiceLeadingSession, midi: number): void {
  session.carryOverNotes.delete(midi);
}

const nameOf = (midi: number, options: JudgeSpellingOptions) =>
  formatNoteNameWithOctave(midi, { keyPc: options.keyPc ?? 0, tonality: options.tonality ?? "major" });

export function judgeVoiceLeading(
  session: VoiceLeadingSession,
  step: HarmonyStepSpec,
  heldMidis: readonly number[],
  strictness: HarmonyJudgeStrictness,
  nowMs: number,
  options: JudgeSpellingOptions = {},
): VoiceLeadingResult {
  const held = [...new Set(heldMidis)].sort((left, right) => left - right);
  // V434-R1 H-34: letting every key go ends the excess-note grace period; the next chord starts a fresh one.
  if (held.length === 0) {
    session.extraSettlingStartMs = undefined;
    return { status: "waiting", advance: false, message: "音を弾いてください" };
  }
  const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
  const extras = held.filter((note) => !allowed.has(pc(note)));
  const carryOverExtras = extras.filter((note) => session.carryOverNotes.has(note));
  const freshExtras = extras.filter((note) => !session.carryOverNotes.has(note));

  if (carryOverExtras.length === 0 && freshExtras.length === 0) session.extraSettlingStartMs = undefined;
  else if (session.extraSettlingStartMs === undefined) session.extraSettlingStartMs = nowMs;
  const elapsed = session.extraSettlingStartMs === undefined ? 0 : nowMs - session.extraSettlingStartMs;

  if (step.requiresFreshStrike && session.freshNoteOns.size === 0) {
    return { status: "waiting", advance: false, message: "もう一度新しく弾いてください" };
  }

  // 3. The delayed release of the previous chord's notes is forgiven before any bass/forbidden warning.
  if (carryOverExtras.length > 0 && freshExtras.length === 0) {
    if (elapsed < SETTLE_MS) return { status: "settling", advance: false };
    return { status: "wrong", advance: false, message: `余剰音 ${nameOf(carryOverExtras[0]!, options)} を離してください` };
  }

  // 4. Forbidden pitch classes (e.g. the omitted 5th).
  const forbidden = held.find((note) => step.forbiddenPcs.includes(pc(note)));
  if (forbidden !== undefined) {
    return { status: "wrong", advance: false, message: step.forbiddenPcs.length === 1 && step.forbiddenPcs[0] === (step.requiredBassPc === undefined ? -1 : (step.requiredBassPc + 7) % 12)
      ? "この課題は第5音を省いて押さえてください"
      : `禁止の音（${nameOf(forbidden, options)}）を外してください` };
  }

  // 5. The required lowest note.
  const bottom = held[0]!;
  if (step.requiredBassPc !== undefined && pc(bottom) !== step.requiredBassPc) {
    const bassName = step.noteNames[0] ?? formatNoteNameWithOctave(step.expectedVoicing[0]!, { keyPc: options.keyPc ?? 0, tonality: options.tonality ?? "major" });
    return { status: "wrong", advance: false, message: `最低音を ${bassName} にしてみましょう` };
  }

  // 6. Required notes that are missing. P27-03-fix-2 F3: no octave, and a note the chord itself owns keeps the chord's
  // own spelling (a C♯7's E♯ stays E♯, not F).
  const missing = step.requiredPcs.find((required) => !held.some((note) => pc(note) === required));
  if (missing !== undefined) {
    const index = step.expectedVoicing.findIndex((note) => pc(note) === missing);
    const written = index >= 0 ? step.noteNames[index] : undefined;
    const name = written === undefined
      ? spellPitchClass(60 + missing, { keyPc: options.keyPc ?? 0, tonality: options.tonality ?? "major" })
      : written.replace(/-?\d+$/, "");
    return { status: "incomplete", advance: false, message: `あと ${name} の音が足りません` };
  }

  // 7. New extra notes (a wrong key held too long).
  if (freshExtras.length > 0) {
    if (elapsed < SETTLE_MS) return { status: "settling", advance: false };
    return { status: "wrong", advance: false, message: `余剰音 ${nameOf(freshExtras[0]!, options)} を離してください` };
  }

  // 8. The chord is complete; compare the voicing (one octave shift for the whole phrase).
  const shifts: readonly (-12 | 0 | 12)[] = session.phraseOctaveShift === undefined ? [-12, 0, 12] : [session.phraseOctaveShift];
  const matched = shifts.find((shift) => same(held, step.expectedVoicing.map((note) => note + shift)));
  if (matched !== undefined) {
    if (session.phraseOctaveShift === undefined) session.phraseOctaveShift = matched;
    return { status: "pass", advance: true };
  }
  if (strictness === "voice-leading") return { status: "voice-hint", advance: false, hint: step.voiceHintOnMismatch };
  return { status: "pass-with-hint", advance: true, hint: step.voiceHintOnMismatch };
}
