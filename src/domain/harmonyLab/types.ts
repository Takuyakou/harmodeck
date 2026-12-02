/** P27-01: the Harmony Lab's own, versioned vocabulary. No React, Tone or browser globals live in this folder. */

export type HarmonyKey = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
/** The practice mode: ガイド (guided) or 見本なし (recall). */
export type HarmonyMode = "guided" | "recall";
/** 声部どおり (voice-leading) or コード一致 (chord-match). */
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
  /** 例: "I", "V7", "viiø7", "bII7#9". */
  readonly degreeLabel: string;
  /** キー移調済みの表示コード名 (例: "D7"). */
  readonly chordSymbol: string;
  /** ガイド表示用の低音側 MIDI 列. */
  readonly lhNotes: readonly number[];
  /** ガイド表示用の上声部 MIDI 列. */
  readonly rhNotes: readonly number[];
  readonly requiredPcs: readonly number[];
  readonly optionalPcs: readonly number[];
  readonly forbiddenPcs: readonly number[];
  readonly requiredBassPc?: number;
  /** `voice-leading` モードの昇順期待 MIDI 列. */
  readonly expectedVoicing: readonly number[];
  /** P27-03-fix-2: `expectedVoicing` と同じ順の、和音から綴った音名 (オクターブ付き, 例 "E♭4"). */
  readonly noteNames: readonly string[];
  readonly voiceMotions: readonly VoiceMotion[];
  /** 同一和音連続の時に true (前打鍵のままの通過を防ぐ). */
  readonly requiresFreshStrike?: boolean;
  /** 観測できた事実だけを書く (手番を断定しない). */
  readonly voiceHintOnMismatch: string;
  /** P27-03: 声部移動の短い表示 (例: `F4 ↓ E4`・`共通音 G4`・`上声固定`). 12キーへ移調して生成する. */
  readonly motionBadge?: string;
  /** P27-03: `motionBadge` の色分け区分 (未指定は解決 `resolve` として扱う). */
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
  /** A short tab label (e.g. Unit 2's 「形 1」). */
  readonly shortLabel?: string;
}

export interface HarmonyUnitMeta {
  readonly unitId: string;
  readonly trackId: TrackId;
  readonly title: string;
  readonly summary: string;
  /** P27-03: マップのカード下部に出す短い A/B 対比ラベル (例: `V→I vs V7→I`). */
  readonly abSummary: string;
  readonly drills: readonly HarmonyDrillMeta[];
}

export interface HarmonyDrill {
  /** 不変スラッグ (例: "dominant-seventh"). 表示番号はカリキュラム配列の順から導出する. */
  readonly unitId: string;
  /** 安定 ID (例: "major-form1"). */
  readonly drillId: string;
  readonly trackId: TrackId;
  readonly title: string;
  readonly defaultKeys: readonly HarmonyKey[];
  readonly examples: readonly CompareExample[];
  /** 本編実技の和音列 (キー別移調関数で生成する). */
  readonly steps: readonly HarmonyStepSpec[];
}

export interface HarmonyLabDrillRecord {
  readonly guidedDoneKeys: readonly HarmonyKey[];
  readonly recallDoneKeys: readonly HarmonyKey[];
  readonly lastKey?: HarmonyKey;
  readonly lastMode?: HarmonyMode;
  readonly lastPracticedAt?: string;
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
  readonly fileVersion: 1;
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
  fileVersion: 1,
  version: 1,
  contentVersion: HARMONY_LAB_CONTENT_VERSION,
  revision: 1,
  units: {},
  circleOfFifthsKeys: {},
});
