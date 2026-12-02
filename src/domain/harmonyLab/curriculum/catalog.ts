/** P27-02: the canonical 19-unit order (design §3, V410-01 adds Units 18–19). */
import type { TrackId } from "../types";

export const HARMONY_LAB_UNIT_SLUGS = [
  "triad-foundation",          // Unit 1
  "dominant-seventh",          // Unit 2
  "voice-leading-principles",  // Unit 3
  "minor-scales-in-practice",  // Unit 4
  "triad-inversions",          // Unit 5 (Phase 2)
  "passing-chords",            // Unit 6 (Phase 2)
  "borrowed-chords",           // Unit 7 (Phase 2)
  "diatonic-7th-cycle",        // Unit 8 (Phase 2)
  "suspensions-and-lydian",    // Unit 9 (Phase 3)
  "modulation-techniques",     // Unit 10 (Phase 3)
  "seven-modes",               // Unit 11 (Phase 3)
  "modal-triads-and-blending", // Unit 12 (Phase 3)
  "jazz-tonic-voicings",       // Unit 13 (Phase 4)
  "dominant-tensions",         // Unit 14 (Phase 4)
  "sus4-sharp9-and-secondary", // Unit 15 (Phase 4)
  "tritone-substitution",      // Unit 16 (Phase 4)
  "chromatic-tension-scales",  // Unit 17 (Phase 4)
  "pedal-and-line-cliche",     // Unit 18 (V410-01)
  "passing-diminished",        // Unit 19 (V410-01)
] as const;

export function unitNumber(unitId: string): number {
  const index = (HARMONY_LAB_UNIT_SLUGS as readonly string[]).indexOf(unitId);
  return index < 0 ? 0 : index + 1;
}

export interface HarmonyUnitCatalogEntry {
  readonly unitId: string;
  readonly trackId: TrackId;
  readonly title: string;
  /** Phase 1b: only Units 1–4 have drills; the rest say 順次追加予定. */
  readonly phase: 1 | 2 | 3 | 4;
}

/** The 19 units' public labels (the map shows Track 1 as open and the rest as coming later). */
export const HARMONY_LAB_UNIT_CATALOG: readonly HarmonyUnitCatalogEntry[] = [
  { unitId: "triad-foundation", trackId: "T1", title: "主要三和音と4声の基本配置", phase: 1 },
  { unitId: "dominant-seventh", trackId: "T1", title: "ドミナントセブンスの解決", phase: 1 },
  { unitId: "voice-leading-principles", trackId: "T1", title: "ボイスリーディング 3 原則", phase: 1 },
  { unitId: "minor-scales-in-practice", trackId: "T1", title: "3 種のマイナーと実戦混用", phase: 1 },
  { unitId: "triad-inversions", trackId: "T2", title: "三和音の転回", phase: 2 },
  { unitId: "passing-chords", trackId: "T2", title: "経過和音", phase: 2 },
  { unitId: "borrowed-chords", trackId: "T2", title: "借用和音", phase: 2 },
  { unitId: "diatonic-7th-cycle", trackId: "T2", title: "4度積みの7th循環", phase: 2 },
  { unitId: "suspensions-and-lydian", trackId: "T3", title: "掛留とリディアン", phase: 3 },
  { unitId: "modulation-techniques", trackId: "T3", title: "転調の技法", phase: 3 },
  { unitId: "seven-modes", trackId: "T3", title: "7つのモード", phase: 3 },
  { unitId: "modal-triads-and-blending", trackId: "T3", title: "モードの2トライアドと混用", phase: 3 },
  { unitId: "jazz-tonic-voicings", trackId: "T4", title: "ジャズのトニック・ヴォイシング", phase: 4 },
  { unitId: "dominant-tensions", trackId: "T4", title: "ドミナントのテンション", phase: 4 },
  { unitId: "sus4-sharp9-and-secondary", trackId: "T4", title: "sus4・♯9・セカンダリードミナント", phase: 4 },
  { unitId: "tritone-substitution", trackId: "T4", title: "裏コード（トライトーン代理）", phase: 4 },
  { unitId: "chromatic-tension-scales", trackId: "T4", title: "クロマチック・テンション・スケール", phase: 4 },
  { unitId: "pedal-and-line-cliche", trackId: "T2", title: "ペダルポイントとラインクリシェ", phase: 2 },
  { unitId: "passing-diminished", trackId: "T2", title: "ディミニッシュの使い方 ― 上行・下行・共通音", phase: 2 },
];

export const TRACK_LABELS: Record<TrackId, string> = {
  T1: "基本終止",
  T2: "転回と借用",
  T3: "転調と旋法",
  T4: "ジャズ和声",
};
