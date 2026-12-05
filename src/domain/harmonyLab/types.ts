/** P27-01: the Harmony Lab's own, versioned vocabulary. No React, Tone or browser globals live in this folder. */

export type HarmonyKey = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
/** The practice mode: 繧ｬ繧､繝・(guided) or 隕区悽縺ｪ縺・(recall). */
export type HarmonyMode = "guided" | "recall";
/** 螢ｰ驛ｨ縺ｩ縺翫ｊ (voice-leading) or 繧ｳ繝ｼ繝我ｸ閾ｴ (chord-match). */
export type HarmonyJudgeStrictness = "voice-leading" | "chord-match";
export type TrackId = "T1" | "T2" | "T3" | "T4";
/** The key's own tonality (the practice mode above is a different axis). */
export type HarmonyTonality = "major" | "minor";

export interface VoiceMotion {
  readonly kind: "common" | "resolve" | "leading" | "contrary";
  readonly fromMidi?: number;
  readonly toMidi: number;
  readonly label?: string;
}

export interface HarmonyStepSpec {
  /** 萓・ "I", "V7", "viiﾃｸ7", "bII7#9". */
  readonly degreeLabel: string;
  /** 繧ｭ繝ｼ遘ｻ隱ｿ貂医∩縺ｮ陦ｨ遉ｺ繧ｳ繝ｼ繝牙錐 (萓・ "D7"). */
  readonly chordSymbol: string;
  /** 繧ｬ繧､繝芽｡ｨ遉ｺ逕ｨ縺ｮ菴朱浹蛛ｴ MIDI 蛻・ */
  readonly lhNotes: readonly number[];
  /** 繧ｬ繧､繝芽｡ｨ遉ｺ逕ｨ縺ｮ荳雁｣ｰ驛ｨ MIDI 蛻・ */
  readonly rhNotes: readonly number[];
  readonly requiredPcs: readonly number[];
  readonly optionalPcs: readonly number[];
  readonly forbiddenPcs: readonly number[];
  readonly requiredBassPc?: number;
  /** `voice-leading` 繝｢繝ｼ繝峨・譏・・悄蠕・MIDI 蛻・ */
  readonly expectedVoicing: readonly number[];
  /** P27-03-fix-2: `expectedVoicing` 縺ｨ蜷後§鬆・・縲∝柱髻ｳ縺九ｉ邯ｴ縺｣縺滄浹蜷・(繧ｪ繧ｯ繧ｿ繝ｼ繝紋ｻ倥″, 萓・"E笙ｭ4"). */
  readonly noteNames: readonly string[];
  readonly voiceMotions: readonly VoiceMotion[];
  /** 蜷御ｸ蜥碁浹騾｣邯壹・譎ゅ↓ true (蜑肴遠骰ｵ縺ｮ縺ｾ縺ｾ縺ｮ騾夐℃繧帝亟縺・. */
  readonly requiresFreshStrike?: boolean;
  /** 隕ｳ貂ｬ縺ｧ縺阪◆莠句ｮ溘□縺代ｒ譖ｸ縺・(謇狗分繧呈妙螳壹＠縺ｪ縺・. */
  readonly voiceHintOnMismatch: string;
  /** P27-03: 螢ｰ驛ｨ遘ｻ蜍輔・遏ｭ縺・｡ｨ遉ｺ (萓・ `F4 竊・E4`繝ｻ`蜈ｱ騾夐浹 G4`繝ｻ`荳雁｣ｰ蝗ｺ螳啻). 12繧ｭ繝ｼ縺ｸ遘ｻ隱ｿ縺励※逕滓・縺吶ｋ. */
  readonly motionBadge?: string;
  /** P27-03: `motionBadge` 縺ｮ濶ｲ蛻・￠蛹ｺ蛻・(譛ｪ謖・ｮ壹・隗｣豎ｺ `resolve` 縺ｨ縺励※謇ｱ縺・. */
  readonly motionKind?: "resolve" | "common" | "contrary";
}

export interface CompareExample {
  readonly id: "A" | "B" | "C" | "NG";
  readonly title: string;
  readonly steps: readonly HarmonyStepSpec[];
  readonly stepDurationsMs?: readonly number[];
}

/** The invariant metadata the curriculum list and the UI share (no notes, no key). */
export interface HarmonyDrillMeta {
  readonly unitId: string;
  readonly drillId: string;
  readonly title: string;
  readonly summary: string;
  readonly tonality: HarmonyTonality;
  readonly defaultKeys: readonly HarmonyKey[];
  readonly principle: string;
  /** A short tab label (e.g. Unit 2's 縲悟ｽ｢ 1縲・. */
  readonly shortLabel?: string;
}

export interface HarmonyUnitMeta {
  readonly unitId: string;
  readonly trackId: TrackId;
  readonly title: string;
  readonly summary: string;
  /** P27-03: 繝槭ャ繝励・繧ｫ繝ｼ繝我ｸ矩Κ縺ｫ蜃ｺ縺咏洒縺・A/B 蟇ｾ豈斐Λ繝吶Ν (萓・ `V竊棚 vs V7竊棚`). */
  readonly abSummary: string;
  readonly drills: readonly HarmonyDrillMeta[];
}

export interface HarmonyDrill {
  /** 荳榊､峨せ繝ｩ繝・げ (萓・ "dominant-seventh"). 陦ｨ遉ｺ逡ｪ蜿ｷ縺ｯ繧ｫ繝ｪ繧ｭ繝･繝ｩ繝驟榊・縺ｮ鬆・°繧牙ｰ主・縺吶ｋ. */
  readonly unitId: string;
  /** 螳牙ｮ・ID (萓・ "major-form1"). */
  readonly drillId: string;
  readonly trackId: TrackId;
  readonly title: string;
  readonly defaultKeys: readonly HarmonyKey[];
  readonly examples: readonly CompareExample[];
  /** 譛ｬ邱ｨ螳滓橿縺ｮ蜥碁浹蛻・(繧ｭ繝ｼ蛻･遘ｻ隱ｿ髢｢謨ｰ縺ｧ逕滓・縺吶ｋ). */
  readonly steps: readonly HarmonyStepSpec[];
}

export type HarmonyPhase = "same-day-guide" | "same-day-recall" | "delay" | "review-guide" | "review-recall" | "check" | "free";
export type HarmonyPassKind = "same-day" | "delay" | "review" | "check";
export interface HarmonyPass { readonly key: HarmonyKey; readonly at: string; readonly kind: HarmonyPassKind; }
export interface HarmonyReviewDue { readonly key: HarmonyKey; readonly since: string; }

export interface HarmonyLabDrillRecord {
  readonly guidedDoneKeys: readonly HarmonyKey[];
  readonly recallDoneKeys: readonly HarmonyKey[];
  readonly lastKey?: HarmonyKey;
  readonly lastMode?: HarmonyMode;
  readonly lastPracticedAt?: string;
  readonly passes: readonly HarmonyPass[];
  readonly sameDayCompletedAt?: string;
  readonly delayFrom?: string;
  readonly delayKey?: HarmonyKey;
  readonly masteredAt?: string;
  readonly checkedAt?: string;
  readonly review?: HarmonyReviewDue;
  readonly freePracticedAt?: string;
}

export interface CircleOfFifthsKeyRecord {
  readonly lastPracticedAt?: string;
  readonly count: number;
  readonly lastSessionId?: string;
}

export interface HarmonyLabResumeTarget {
  readonly unitId: string;
  readonly drillId: string;
  readonly key: HarmonyKey;
  readonly mode: HarmonyMode;
  readonly at: string;
}

export interface HarmonyLabFile {
  readonly app: "loopvault-harmony-lab";
  readonly fileVersion: 2;
  readonly version: 1;
  readonly contentVersion: 1;
  readonly revision: number;
  readonly units: Readonly<Record<string, { readonly drills: Readonly<Record<string, HarmonyLabDrillRecord>> }>>;
  readonly circleOfFifthsKeys: Readonly<Record<string, CircleOfFifthsKeyRecord>>;
  readonly circleOfFifthsLastKey?: HarmonyKey;
  readonly lastResume?: HarmonyLabResumeTarget;
}

/** UI/session only: one Recall attempt; a revealed answer keeps `assisted` for the rest of the attempt. */
export interface RecallAttemptState {
  readonly attemptId: string;
  readonly assisted: boolean;
  readonly revealed: boolean;
}

export const HARMONY_LAB_APP = "loopvault-harmony-lab" as const;
export const HARMONY_LAB_NAMESPACE = "harmony-lab" as const;
export const HARMONY_LAB_FILE = "harmony-lab-v1.json" as const;
export const HARMONY_LAB_CONTENT_VERSION = 1 as const;

export const emptyHarmonyLabFile = (): HarmonyLabFile => ({
  app: HARMONY_LAB_APP,
  fileVersion: 2,
  version: 1,
  contentVersion: HARMONY_LAB_CONTENT_VERSION,
  revision: 1,
  units: {},
  circleOfFifthsKeys: {},
});
