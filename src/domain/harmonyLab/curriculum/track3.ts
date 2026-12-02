/**
 * P27-03: Track 3 (Units 9–12, 16 drills) — suspensions, modulation, the seven modes, and modal two-triad playing.
 * Written once in C and transposed by `builder.ts`; the absolute MIDI numbers are the design's.
 */
import { createTrackCurriculum, omittedFifth, type DrillSpec, type RawDrill, type RawStep, type RawUnit } from "./builder";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta } from "../types";

/* ---------------------------------------------------------------- Unit 9: suspensions and lydian */

const cMajor = (): RawStep => ({ degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "I を押さえます" });

const u9Sus4: readonly RawStep[] = [
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "第5音を省いた V7 から、掛留へ進みます" },
  { degreeLabel: "Isus4", notes: [48, 65, 67, 72], rootPc: 0, suffix: "sus4", motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "第7音の {p:65} をそのまま残すと、4度の掛留になります" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "掛留した {n:65} を半音下げて {n:64} へ解決します" },
];

const u9Sus2: readonly RawStep[] = [
  { degreeLabel: "Isus2", notes: [48, 62, 67, 72], rootPc: 0, suffix: "sus2", hint: "3度を持たない、浮遊した響きから始めます" },
  { degreeLabel: "IVsus2", notes: [53, 65, 67, 72], rootPc: 5, suffix: "sus2", hint: "同じ2度の響きを4度上のベースへ移します" },
  { degreeLabel: "Isus2", notes: [48, 62, 67, 72], rootPc: 0, suffix: "sus2", motion: { kind: "common", fromMidi: 67, toMidi: 67 }, hint: "解決しないまま、同じ響きへ戻ります" },
];

const u9Lydian: readonly RawStep[] = [
  { degreeLabel: "IVmaj7♯11", notes: [53, 64, 69, 71], rootPc: 5, suffix: "maj7♯11", requiredPcs: [5, 9, 4, 11], hint: "4度の上に ♯11 を重ねたリディアンの響きです" },
  { degreeLabel: "Imaj7♯11", notes: [48, 64, 66, 71], rootPc: 0, suffix: "maj7♯11", requiredPcs: [0, 4, 11, 6], motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "共通音 {n:64} を保ち、♯11 を同じ高さで響かせます" },
];

const unit9Drills: RawDrill[] = [
  {
    meta: {
      unitId: "suspensions-and-lydian", drillId: "sus4-resolve", title: "1. sus4 の解決遅延（V7 – Isus4 – I）",
      summary: "第7音を4度として残し、半音下げて3度へ解決します", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "掛留（4度）の遅れた解決",
    },
    baseKey: 0, steps: u9Sus4,
    examples: [
      { id: "A", title: "V7 → Isus4 → I（解決の遅延）", steps: u9Sus4 },
      { id: "B", title: "V7 → I（掛留を挟まない）", steps: [u9Sus4[0]!, { ...cMajor(), motion: { kind: "resolve", fromMidi: 65, toMidi: 64 } }] },
    ],
  },
  {
    meta: {
      unitId: "suspensions-and-lydian", drillId: "sus2-flow", title: "2. sus2 の独立浮遊（Isus2 – IVsus2 – Isus2）",
      summary: "3度を持たない sus2 のまま、解決せずに漂わせます", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "sus2 の独立した浮遊",
    },
    baseKey: 0, steps: u9Sus2,
    examples: [
      { id: "A", title: "I – IV – I（3度のある進行）", steps: [cMajor(), { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "3度のある IV" }, cMajor()] },
      { id: "B", title: "Isus2 – IVsus2 – Isus2（独立浮遊）", steps: u9Sus2 },
    ],
  },
  {
    meta: {
      unitId: "suspensions-and-lydian", drillId: "lydian-maj7sharp11", title: "3. リディアン（IVmaj7♯11 – Imaj7♯11）",
      summary: "maj7 に ♯11 を足した、明るく浮遊する響きを弾きます", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "リディアンの特性音 ♯11",
    },
    baseKey: 0, steps: u9Lydian,
    examples: [
      { id: "A", title: "{c:0:maj7}（自然な4度）", steps: [{ degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "自然な4度の {p:65} を含む Imaj7" }] },
      { id: "B", title: "Cmaj7♯11（リディアン ♯11）", steps: [{ degreeLabel: "Imaj7♯11", notes: [48, 64, 66, 71], rootPc: 0, suffix: "maj7♯11", requiredPcs: [0, 4, 11, 6], hint: "♯11 の {p:66} がリディアンの色を作ります" }] },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 10: modulation techniques */

const u10Pivot: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "{tonic} の I から始めます" },
  { degreeLabel: "vi", notes: [45, 64, 69, 72], rootPc: 9, suffix: "m", motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "{tonic} の vi は、{c:7:} では ii として働くピボットです" },
  { degreeLabel: "V7/G", notes: [50, 62, 66, 72], rootPc: 2, suffix: "7", forbiddenPcs: omittedFifth(2), motion: { kind: "common", fromMidi: 72, toMidi: 72 }, hint: "{c:7:} の V7（{c:2:7}）として、第5音を省いて押さえます" },
  { degreeLabel: "I/G", notes: [43, 62, 67, 71], rootPc: 7, suffix: "", motion: { kind: "resolve", fromMidi: 66, toMidi: 67 }, hint: "導音 {n:66} を {n:67} へ上げて、{c:7:} の I に着地します" },
];

const u10Direct: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "{tonic} の I を押さえます" },
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "{tonic} の V7 でいったん閉じます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "{tonic} の I へ解決します" },
  {
    degreeLabel: "I/♭II", notes: [49, 65, 68, 73], rootPc: 1, suffix: "", rootSpellHint: "flat",
    motion: { kind: "resolve", fromMidi: 64, toMidi: 65 }, hint: "準備なしで、半音上の {c:1b:} の I へ直接移ります",
  },
  {
    degreeLabel: "V7/♭II", notes: [44, 66, 68, 72], rootPc: 8, suffix: "7", rootSpellHint: "flat", forbiddenPcs: omittedFifth(8),
    motion: { kind: "common", fromMidi: 68, toMidi: 68 }, hint: "{c:1b:} の V7（{c:8b:7}）です",
  },
  {
    degreeLabel: "I/♭II", notes: [49, 65, 68, 73], rootPc: 1, suffix: "", rootSpellHint: "flat",
    motion: { kind: "resolve", fromMidi: 66, toMidi: 65 }, hint: "第7音 {n:66} を半音下げて {n:65} へ解決します",
  },
];

const u10Branch1: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "{tonic} の I から減7へ入ります" },
  {
    degreeLabel: "♯vdim7", notes: [44, 62, 65, 71], rootPc: 8, suffix: "dim7", rootSpellHint: "sharp",
    motion: { kind: "contrary", fromMidi: 67, toMidi: 65 }, hint: "{c:8#:dim7} は4つの音が等間隔。どこを半音下げるかで行き先が変わります",
  },
  { degreeLabel: "V7/vi", notes: [52, 62, 68, 71], rootPc: 4, suffix: "7", motion: { kind: "common", fromMidi: 62, toMidi: 62 }, hint: "{p:65} を半音下げて {p:64} にすると、{c:4:7}（{c:9:m} の V7）になります" },
  { degreeLabel: "vi", notes: [45, 64, 69, 72], rootPc: 9, suffix: "m", motion: { kind: "resolve", fromMidi: 68, toMidi: 69 }, hint: "導音 {n:68} を {n:69} へ上げて {c:9:m} に着地します" },
  {
    degreeLabel: "♯vdim7", notes: [44, 62, 65, 71], rootPc: 8, suffix: "dim7", rootSpellHint: "sharp", requiresFreshStrike: true,
    hint: "同じ減7へ戻り、今度は別の音を半音下げます",
  },
  {
    degreeLabel: "V7/i", notes: [43, 62, 65, 71], rootPc: 7, suffix: "7",
    motion: { kind: "resolve", fromMidi: 44, toMidi: 43 }, hint: "{p:68} を半音下げて {p:67} にすると、{c:7:7}（{c:0:m} の V7）になります",
  },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", motion: { kind: "resolve", fromMidi: 65, toMidi: 63 }, hint: "第7音 {n:65} を全音下げて {n:63} へ解決し、{c:0:m} に着地します" },
];

const u10Branch2: readonly RawStep[] = [
  { degreeLabel: "♯vdim7", notes: [44, 62, 65, 71], rootPc: 8, suffix: "dim7", rootSpellHint: "sharp", hint: "{c:8#:dim7} から、残り2つの行き先を作ります" },
  {
    degreeLabel: "V7/♭III", notes: [46, 62, 65, 68], rootPc: 10, suffix: "7", rootSpellHint: "flat",
    motion: { kind: "resolve", fromMidi: 71, toMidi: 70 }, hint: "{p:71} を半音下げて {p:70b} にすると、{c:10b:7}（{c:3b:m} の V7）になります",
  },
  { degreeLabel: "♭iii", notes: [51, 63, 66, 70], rootPc: 3, suffix: "m", rootSpellHint: "flat", motion: { kind: "resolve", fromMidi: 62, toMidi: 63 }, hint: "{c:3b:m} に着地します" },
  {
    degreeLabel: "♯vdim7", notes: [44, 62, 65, 71], rootPc: 8, suffix: "dim7", rootSpellHint: "sharp", requiresFreshStrike: true,
    hint: "もう一度 {c:8#:dim7} へ戻ります",
  },
  {
    degreeLabel: "V7/♯iv", notes: [49, 61, 65, 71], rootPc: 1, suffix: "7", rootSpellHint: "sharp", forbiddenPcs: omittedFifth(1),
    motion: { kind: "resolve", fromMidi: 62, toMidi: 61 }, hint: "{p:62} を半音下げて {p:61} にすると、{c:1#:7}（{c:6#:m} の V7）になります",
  },
  { degreeLabel: "♯iv", notes: [42, 61, 66, 69], rootPc: 6, suffix: "m", rootSpellHint: "sharp", motion: { kind: "resolve", fromMidi: 65, toMidi: 66 }, hint: "{c:6#:m} に着地します" },
];

const u10Sequence: readonly RawStep[] = [
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "{tonic} の ii7 から ii-V を始めます" },
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "{tonic} の V7。7th の {n:65} を {n:64} へ下げます" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "{tonic} の Imaj7 に着地します" },
  { degreeLabel: "i7", notes: [48, 63, 67, 70], rootPc: 0, suffix: "m7", motion: { kind: "contrary", fromMidi: 64, toMidi: 63 }, hint: "同じ {tonic} を短調の i7 に変え、次の ii-V の準備をします" },
  { degreeLabel: "V7/♭VII", notes: [53, 63, 65, 69], rootPc: 5, suffix: "7", forbiddenPcs: omittedFifth(5), motion: { kind: "resolve", fromMidi: 70, toMidi: 69 }, hint: "{c:10b:} の V7（{c:5:7}）へ移ります" },
  { degreeLabel: "♭VIImaj7", notes: [46, 62, 65, 69], rootPc: 10, suffix: "maj7", rootSpellHint: "flat", motion: { kind: "resolve", fromMidi: 63, toMidi: 62 }, hint: "{c:10b:maj7} に着地し、半音下のキーへ転調が完了します" },
];

const unit10Drills: RawDrill[] = [
  {
    meta: {
      unitId: "modulation-techniques", drillId: "pivot-modulation", title: "1. ピボット転調（{tonic} → {c:7:} へ vi=ii で接続）",
      summary: "共通和音 vi（={c:7:} の ii）を扉にして {c:7:} へ移ります", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "ピボット（共通和音）転調",
    },
    baseKey: 0, steps: u10Pivot,
    examples: [
      { id: "A", title: "直接転調（{tonic} → {c:1b:}）", steps: [cMajor(), { degreeLabel: "I/♭II", notes: [49, 65, 68, 73], rootPc: 1, suffix: "", rootSpellHint: "flat", hint: "準備なしで半音上へ" }] },
      { id: "B", title: "ピボット転調（{tonic} → {c:9:m} → {c:2:7} → {c:7:}）", steps: u10Pivot },
    ],
  },
  {
    meta: {
      unitId: "modulation-techniques", drillId: "direct-modulation", title: "2. 直接転調（{tonic} → {c:1b:} 半音上転調）",
      summary: "準備なしで半音上のキーへ移り、新しい調で閉じます", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "直接転調",
    },
    baseKey: 0, steps: u10Direct,
    examples: [
      { id: "A", title: "直接転調（{tonic} → {c:1b:}）", steps: u10Direct },
      { id: "B", title: "ピボット転調（{tonic} → {c:9:m} → {c:2:7} → {c:7:}）", steps: u10Pivot },
    ],
  },
  {
    meta: {
      unitId: "modulation-techniques", drillId: "dim7-branch-1", title: "3. 減7の4分岐 ①（{c:8#:dim7} → {c:9:m} / {c:0:m}）",
      summary: "減7の1音を半音下げ、{c:9:m} と {c:0:m} の V7 を作ります", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "減7の半音分岐（{c:9:m} / {c:0:m}）",
    },
    baseKey: 0, steps: u10Branch1,
    examples: [
      { id: "A", title: "減7を使わない（{tonic} → {c:4:7} → {c:9:m}）", steps: [cMajor(), { degreeLabel: "V7/vi", notes: [52, 62, 68, 71], rootPc: 4, suffix: "7", hint: "{c:4:7} へ直接進みます" }, { degreeLabel: "vi", notes: [45, 64, 69, 72], rootPc: 9, suffix: "m", hint: "{c:9:m} へ" }] },
      { id: "B", title: "減7の分岐（{tonic} → {c:8#:dim7} → {c:4:7} → {c:9:m}）", steps: u10Branch1.slice(0, 4) },
    ],
  },
  {
    meta: {
      unitId: "modulation-techniques", drillId: "dim7-branch-2", title: "4. 減7の4分岐 ②（{c:8#:dim7} → {c:3b:m} / {c:6#:m}）",
      summary: "同じ減7から、残り2つのキーへ分岐します", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "減7の半音分岐（{c:3b:m} / {c:6#:m}）",
    },
    baseKey: 0, steps: u10Branch2,
    examples: [
      { id: "A", title: "減7を使わない（{tonic} → {c:10b:7} → {c:3b:m}）", steps: [{ degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "{tonic} から" }, { degreeLabel: "V7/♭III", notes: [46, 62, 65, 68], rootPc: 10, suffix: "7", rootSpellHint: "flat", hint: "{c:10b:7} へ直接進みます" }, { degreeLabel: "♭iii", notes: [51, 63, 66, 70], rootPc: 3, suffix: "m", rootSpellHint: "flat", hint: "{c:3b:m} へ" }] },
      { id: "B", title: "減7の分岐（{c:8#:dim7} → {c:10b:7} → {c:3b:m}）", steps: u10Branch2.slice(0, 3) },
    ],
  },
  {
    meta: {
      unitId: "modulation-techniques", drillId: "ii-v-sequence", title: "5. ii-V シークエンス転調（{tonic} → {c:10b:}）",
      summary: "ii-V を丸ごと次のキーへずらして、半音下の {c:10b:} へ移ります", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "ii-V シークエンス転調",
    },
    baseKey: 0, steps: u10Sequence,
    examples: [
      { id: "A", title: "1つのキーで完結する ii-V-I", steps: u10Sequence.slice(0, 3) },
      { id: "B", title: "ii-V をずらして {c:10b:} へ", steps: u10Sequence },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 11: seven modes */

const u11LydianMixolydian: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "まず素の {tonic} を押さえます" },
  { degreeLabel: "II/I", notes: [48, 66, 69, 74], rootPc: 2, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "resolve", fromMidi: 64, toMidi: 66 }, hint: "ベース {p:48} の上で {p:62} トライアドを重ねると、♯4 がリディアンの色になります" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", motion: { kind: "resolve", fromMidi: 66, toMidi: 64 }, hint: "♯4 を♮4 へ戻します" },
  { degreeLabel: "♭VII", notes: [46, 65, 70, 74], rootPc: 10, suffix: "", rootSpellHint: "flat", motion: { kind: "contrary", fromMidi: 72, toMidi: 70 }, hint: "♭VII を置くと、ミクソリディアンの ♭7 が聴こえます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", motion: { kind: "resolve", fromMidi: 70, toMidi: 72 }, hint: "♭7 を♮7 へ戻し、イオニアンへ帰ります" },
];

const u11Dorian: readonly RawStep[] = [
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "短調の i から始めます" },
  { degreeLabel: "IV/i", notes: [48, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "長6度の {p:69} が、ドリアンの明るさを作ります" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", motion: { kind: "common", fromMidi: 72, toMidi: 72 }, hint: "同じ響きのまま i へ戻ります" },
];

const u11Phrygian: readonly RawStep[] = [
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "短調の i から始めます" },
  { degreeLabel: "♭II", notes: [49, 65, 68, 73], rootPc: 1, suffix: "", rootSpellHint: "flat", motion: { kind: "resolve", fromMidi: 72, toMidi: 73 }, hint: "♭2 の {p:49} が、フリジアンの緊張を作ります" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", motion: { kind: "resolve", fromMidi: 73, toMidi: 72 }, hint: "♭2 を主音へ戻します" },
];

const u11Locrian: readonly RawStep[] = [
  { degreeLabel: "iø7", notes: [48, 63, 66, 70], rootPc: 0, suffix: "ø7", hint: "♭2 と ♭5 を同時に持つ響きです" },
  { degreeLabel: "♭IImaj7", notes: [49, 65, 68, 72], rootPc: 1, suffix: "maj7", rootSpellHint: "flat", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "♭IImaj7 を挟むと、ロクリアンの♭5 が際立ちます" },
  { degreeLabel: "iø7", notes: [48, 63, 66, 70], rootPc: 0, suffix: "ø7", motion: { kind: "resolve", fromMidi: 72, toMidi: 70 }, hint: "♭5 を保ったまま、元の響きへ戻ります" },
];

const unit11Drills: RawDrill[] = [
  {
    meta: {
      unitId: "seven-modes", drillId: "mode-lydian-mixolydian", title: "1. リディアン（♯4）＆ミクソリディアン（♭7）",
      summary: "同じ主音 {tonic} のまま ♯4 と ♭7 を足し引きします", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "リディアンの♯4・ミクソリディアンの♭7",
    },
    baseKey: 0, steps: u11LydianMixolydian,
    examples: [
      { id: "A", title: "イオニアン（{tonic} – {c:5:} – {tonic}）", steps: [cMajor(), { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "自然な4度" }, cMajor()] },
      { id: "B", title: "リディアン（{tonic} – {c:2:}/{p:48} – {tonic}）", steps: [cMajor(), u11LydianMixolydian[1]!, cMajor()] },
    ],
  },
  {
    meta: {
      unitId: "seven-modes", drillId: "mode-dorian", title: "2. ドリアン（短調 ＋ ♮6）",
      summary: "短3度のまま長6度を残す、ドリアンの明るい短調です", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "ドリアンの♮6",
    },
    baseKey: 0, steps: u11Dorian,
    examples: [
      { id: "A", title: "自然的短音階（i – iv – i）", steps: [u11Dorian[0]!, { degreeLabel: "iv", notes: [53, 65, 68, 72], rootPc: 5, suffix: "m", hint: "短6度の {p:68} を含みます" }, u11Dorian[0]!] },
      { id: "B", title: "ドリアン（i – IV/i – i）", steps: u11Dorian },
    ],
  },
  {
    meta: {
      unitId: "seven-modes", drillId: "mode-phrygian", title: "3. フリジアン（♭2 の緊張）",
      summary: "主音のすぐ半音上に♭2 を置いた、緊張感のある響きです", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "フリジアンの♭2",
    },
    baseKey: 0, steps: u11Phrygian,
    examples: [
      { id: "A", title: "自然的短音階（i – iv – i）", steps: [u11Phrygian[0]!, { degreeLabel: "iv", notes: [53, 65, 68, 72], rootPc: 5, suffix: "m", hint: "♭2 を持たない短調" }, u11Phrygian[0]!] },
      { id: "B", title: "フリジアン（i – ♭II – i）", steps: u11Phrygian },
    ],
  },
  {
    meta: {
      unitId: "seven-modes", drillId: "mode-locrian", title: "4. ロクリアン（♭2・♭5）",
      summary: "♭2 と♭5 を同時に持つ、最も不安定なモードです", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "ロクリアンの♭2・♭5",
    },
    baseKey: 0, steps: u11Locrian,
    examples: [
      { id: "A", title: "ドリアン（i – IV/i – i）", steps: [u11Locrian[0]!, { degreeLabel: "IV/i", notes: [48, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 0, slashBassPc: 0, hint: "♭5 を持たない響き" }, u11Locrian[0]!] },
      { id: "B", title: "ロクリアン（iø7 – ♭IImaj7 – iø7）", steps: u11Locrian },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 12: modal two-triad and blending */

const u12Pedal: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ベース {tonic} の I から始めます" },
  { degreeLabel: "♭VII/I", notes: [48, 65, 70, 74], rootPc: 10, suffix: "", rootSpellHint: "flat", bassPc: 0, slashBassPc: 0, motionLabel: "ベース固定", motionKind: "common", hint: "ベースは {p:48} のまま、上に {c:10b:} トライアドを重ねます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "同じベースで I へ戻ります" },
  { degreeLabel: "II/I", notes: [48, 66, 69, 74], rootPc: 2, suffix: "", bassPc: 0, slashBassPc: 0, motionLabel: "ベース固定", motionKind: "common", hint: "ベースは {p:48} のまま、上に {c:2:} トライアドを重ねます" },
];

const u12MajorMixolydian: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "メジャーの I から始めます" },
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "ダイアトニックな IV です" },
  { degreeLabel: "♭VII", notes: [46, 65, 70, 74], rootPc: 10, suffix: "", rootSpellHint: "flat", motion: { kind: "contrary", fromMidi: 72, toMidi: 70 }, hint: "♭7 を借りてミクソリディアンの色を混ぜます" },
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "resolve", fromMidi: 70, toMidi: 71 }, hint: "♭7 の {n:70} を半音上げて {n:71}（♮7）へ戻します" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "メジャーの I へ解決します" },
];

const u12MajorLydian: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "メジャーの I から始めます" },
  { degreeLabel: "II/I", notes: [48, 66, 69, 74], rootPc: 2, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "resolve", fromMidi: 64, toMidi: 66 }, hint: "ベース {p:48} の上で {c:2:} トライアドを重ね、♯4 を混ぜます" },
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", motion: { kind: "resolve", fromMidi: 66, toMidi: 65 }, hint: "♯4 の {n:66} を半音下げて {n:65}（♮4）へ戻します" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "メジャーの I へ帰ります" },
];

const u12DorianAeolian: readonly RawStep[] = [
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "ドリアンの i から始めます" },
  { degreeLabel: "IV/i", notes: [48, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "♮6 の {p:69} がドリアンの色です" },
  { degreeLabel: "♭VI", notes: [44, 63, 68, 72], rootPc: 8, suffix: "", rootSpellHint: "flat", motion: { kind: "resolve", fromMidi: 69, toMidi: 68 }, hint: "♮6 の {n:69} を半音下げて {n:68}（♭6）にすると、自然短音階の色になります" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", motion: { kind: "common", fromMidi: 72, toMidi: 72 }, hint: "♭6 を残したまま i へ戻ります" },
];

const unit12Drills: RawDrill[] = [
  {
    meta: {
      unitId: "modal-triads-and-blending", drillId: "two-triad-pedal", title: "1. ベース固定・2トライアド（{tonic} – {c:10b:}/{p:48} – {tonic} – {c:2:}/{p:48}）",
      summary: "左手のベース {p:48} を動かさず、右手のトライアドだけを往復します", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "ペダルベース上の2トライアド",
    },
    baseKey: 0, steps: u12Pedal,
    examples: [
      { id: "A", title: "単一トライアド（{tonic} – {tonic}）", steps: [cMajor(), cMajor()] },
      { id: "B", title: "ペダル上の2トライアド（{tonic} – {c:10b:}/{p:48} – {tonic} – {c:2:}/{p:48}）", steps: u12Pedal },
    ],
  },
  {
    meta: {
      unitId: "modal-triads-and-blending", drillId: "blend-major-mixolydian", title: "2. 1音差ブレンド：メジャー ＋ ミクソリディアン（♭7→♮7）",
      summary: "♭7 だけを借りて、すぐ♮7 へ戻す1音差の混用です", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "メジャーとミクソリディアンの1音差ブレンド",
    },
    baseKey: 0, steps: u12MajorMixolydian,
    examples: [
      { id: "A", title: "メジャーのみ（I – IV – V7 – I）", steps: [cMajor(), { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "ダイアトニック" }, { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "♮7 のまま" }, cMajor()] },
      { id: "B", title: "♭7 を混ぜる（I – IV – ♭VII – V7 – I）", steps: u12MajorMixolydian },
    ],
  },
  {
    meta: {
      unitId: "modal-triads-and-blending", drillId: "blend-major-lydian", title: "3. 1音差ブレンド：メジャー ＋ リディアン（♯4→♮4）",
      summary: "♯4 だけを借りて、すぐ♮4 へ戻す1音差の混用です", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "メジャーとリディアンの1音差ブレンド",
    },
    baseKey: 0, steps: u12MajorLydian,
    examples: [
      { id: "A", title: "メジャーのみ（I – IV – I）", steps: [cMajor(), { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "♮4 のまま" }, cMajor()] },
      { id: "B", title: "♯4 を混ぜる（I – II/I – IV – I）", steps: u12MajorLydian },
    ],
  },
  {
    meta: {
      unitId: "modal-triads-and-blending", drillId: "blend-dorian-aeolian", title: "4. 1音差ブレンド：ドリアン ＋ 自然的短音階（♮6→♭6）",
      summary: "♮6 と♭6 の1音だけを入れ替えて、短調の色を変えます", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "ドリアンと自然的短音階の1音差ブレンド",
    },
    baseKey: 0, steps: u12DorianAeolian,
    examples: [
      { id: "A", title: "ドリアンのみ（i – IV/i – i）", steps: [u12DorianAeolian[0]!, u12DorianAeolian[1]!, u12DorianAeolian[0]!] },
      { id: "B", title: "♭6 を混ぜる（i – IV/i – ♭VI – i）", steps: u12DorianAeolian },
    ],
  },
];

/* ---------------------------------------------------------------- Track 3 units */

const UNITS: readonly RawUnit[] = [
  {
    meta: {
      unitId: "suspensions-and-lydian", trackId: "T3", title: "掛留とリディアン色彩",
      summary: "sus4 の遅れた解決・sus2 の浮遊・maj7♯11 のリディアン色彩を弾き分けます",
      abSummary: "Cmaj7（自然な4度） vs Cmaj7♯11（リディアン #11）",
    },
    drills: unit9Drills,
  },
  {
    meta: {
      unitId: "modulation-techniques", trackId: "T3", title: "転調の4手法",
      summary: "ピボット・直接・減7の4分岐・ii-V シークエンスでキーを移ります",
      abSummary: "直接転調（C→D♭） vs ピボット/減7分岐",
    },
    drills: unit10Drills,
  },
  {
    meta: {
      unitId: "seven-modes", trackId: "T3", title: "7つのモードの響き比べ",
      summary: "同じ主音 C のまま、♯4・♮6・♭7・♭2・♭5 を入れ替えて色を聴きます",
      abSummary: "イオニアン（C-F-C） vs リディアン（C-D/C-C）",
    },
    drills: unit11Drills,
  },
  {
    meta: {
      unitId: "modal-triads-and-blending", trackId: "T3", title: "モードの2トライアド奏法と1音差ブレンド",
      summary: "ベース固定の2トライアドと、1音だけ違うモードの混用を弾きます",
      abSummary: "単一トライアド（C-C） vs 2トライアド＆ブレンド（C-B♭/C-C-D/C）",
    },
    drills: unit12Drills,
  },
];

const curriculum = createTrackCurriculum(UNITS);

export function getTrack3Units(): readonly HarmonyUnitMeta[] {
  return curriculum.getUnits();
}

export function getTrack3Drill(unitId: string, drillId: string): HarmonyDrillMeta | undefined {
  return curriculum.getDrillMeta(unitId, drillId);
}

export function allTrack3Drills(): readonly HarmonyDrillMeta[] {
  return curriculum.allDrills();
}

export function getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  return curriculum.getDrillSpec(unitId, drillId, key);
}

export { curriculum as track3Curriculum };
