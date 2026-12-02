/**
 * P27-03: Track 2 (Units 5–8, 10 drills) — inversions, passing chords, borrowed chords and the 4th cycle.
 * Every step is written once in C and transposed by `builder.ts`; the absolute MIDI numbers are the design's.
 */
import { createTrackCurriculum, omittedFifth, type DrillSpec, type RawDrill, type RawStep, type RawUnit } from "./builder";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta } from "../types";

/* ---------------------------------------------------------------- Unit 5: inversions */

const u5First: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "3度ベースの転回形へ、ベースだけを動かします" },
  { degreeLabel: "I/3", notes: [52, 60, 67, 72], rootPc: 0, suffix: "", bassPc: 4, slashBassPc: 4, motion: { kind: "common", fromMidi: 67, toMidi: 67 }, hint: "最低音を3度の {p:64} にすると、ベースが順次でつながります" },
  { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", hint: "転回形から元のルート位置へ戻して終えます" },
];

const u5Second: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "まずルート位置の I を押さえます" },
  { degreeLabel: "I/5", notes: [43, 67, 72, 76], rootPc: 0, suffix: "", bassPc: 7, slashBassPc: 7, motionLabel: "上声固定", motionKind: "common", hint: "最低音だけを5度へ下げ、上声3音はそのまま残します" },
  { degreeLabel: "V7", notes: [43, 67, 71, 77], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), requiresFreshStrike: true, motion: { kind: "resolve", fromMidi: 77, toMidi: 76 }, hint: "第5音を省いた4声で、第7音を半音下げて解決します" },
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "第2転回形の拡張から、ルート位置の I へ戻ります" },
];

const u5Pedal: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "トニックのベースを保ったまま押さえます" },
  { degreeLabel: "IV/1", notes: [48, 69, 72, 77], rootPc: 5, suffix: "", bassPc: 0, slashBassPc: 0, motionLabel: "最低音固定", motionKind: "common", hint: "最低音 {p:48} を動かさず、上声だけを IV の構成音へ広げます" },
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "ペダルを保ったまま I へ戻ります" },
];

const unit5Drills: RawDrill[] = [
  {
    meta: {
      unitId: "triad-inversions", drillId: "first-inversion", title: "1. 第1転回形でつなぐ（I – I/3 – IV）",
      summary: "3度ベースの I/3 を挟み、ベースを順次でつなぎます", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "3度ベースの経過和音",
    },
    baseKey: 0, steps: u5First,
    examples: [
      { id: "A", title: "すべてルート位置（I – IV – V7 – I）", steps: [
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "ルート位置で押さえます" },
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
      ] },
      { id: "B", title: "転回形入り（I – I/3 – IV – I/5 – V7 – I）", steps: [
        ...u5First,
        { degreeLabel: "I/5", notes: [43, 67, 72, 76], rootPc: 0, suffix: "", bassPc: 7, slashBassPc: 7, hint: "5度ベースへ" },
        { degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "ルート位置の V7 へ" },
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "解決します" },
      ] },
    ],
  },
  {
    meta: {
      unitId: "triad-inversions", drillId: "second-inversion-cadential", title: "2. 第2転回形の終止拡張（I – I/5 – V7 – I）",
      summary: "5度ベースの I/5 でドミナントを厚く準備します", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "5度ベースのドミナント拡張",
    },
    baseKey: 0, steps: u5Second,
    examples: [
      { id: "A", title: "すべてルート位置（I – IV – V7 – I）", steps: [
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "ルート位置で押さえます" },
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
      ] },
      { id: "B", title: "転回形入り（I – I/3 – IV – I/5 – V7 – I）", steps: [
        u5First[0]!,
        { degreeLabel: "I/3", notes: [52, 60, 67, 72], rootPc: 0, suffix: "", bassPc: 4, slashBassPc: 4, hint: "3度ベースへ" },
        u5First[2]!,
        u5Second[1]!,
        u5Second[2]!,
        u5Second[3]!,
      ] },
    ],
  },
  {
    meta: {
      unitId: "triad-inversions", drillId: "pedal-plagal", title: "3. トニックペダル転回（I – IV/1 – I）",
      summary: "最低音 {p:48} を固定したまま IV を重ね、変色と回帰を聴きます", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "ペダル上の IV/1",
    },
    baseKey: 0, steps: u5Pedal,
    examples: [
      { id: "A", title: "すべてルート位置（I – IV – V7 – I）", steps: [
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", hint: "ルート位置で押さえます" },
        { degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "ルート位置で押さえます" },
        { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
      ] },
      { id: "B", title: "転回形入り（I – I/3 – IV – I/5 – V7 – I）", steps: [
        u5First[0]!,
        { degreeLabel: "I/3", notes: [52, 60, 67, 72], rootPc: 0, suffix: "", bassPc: 4, slashBassPc: 4, hint: "3度ベースへ" },
        u5First[2]!,
        u5Second[1]!,
        u5Second[2]!,
        u5Second[3]!,
      ] },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 6: passing chords */

const u6Hold: readonly RawStep[] = [
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "まず IV を4声で押さえます" },
  { degreeLabel: "IV/3", notes: [45, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 9, slashBassPc: 9, motionLabel: "上声固定", motionKind: "common", hint: "ベースだけを {p:45} へ下げ、上声3音は同じ高さに残します" },
  { degreeLabel: "ii", notes: [50, 65, 69, 74], rootPc: 2, suffix: "m", hint: "保った上声のまま、ベースを {p:50} へ進めます" },
];

const u6Move: readonly RawStep[] = [
  { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", hint: "IV を押さえます" },
  { degreeLabel: "I/3", notes: [52, 67, 72, 76], rootPc: 0, suffix: "", bassPc: 4, slashBassPc: 4, motion: { kind: "contrary", fromMidi: 77, toMidi: 76 }, hint: "ベースを {p:52} へ上げ、上声3音はまとめて半音下げます" },
  { degreeLabel: "ii", notes: [50, 65, 69, 74], rootPc: 2, suffix: "m", hint: "経過和音から ii へ着地します" },
];

const u6Dim: readonly RawStep[] = [
  { degreeLabel: "ii", notes: [50, 65, 69, 74], rootPc: 2, suffix: "m", hint: "{c:2:m} から半音上の経過和音へ進みます" },
  {
    degreeLabel: "♯iidim7", notes: [51, 66, 69, 72], rootPc: 3, suffix: "dim7", rootSpellHint: "sharp",
    requiredPcs: [3, 6, 9, 0], bassPc: 3, motion: { kind: "common", fromMidi: 69, toMidi: 69 },
    hint: "形を先に体感します。減7和音の仕組みは Unit 8 で学びます",
  },
  { degreeLabel: "iii", notes: [52, 64, 67, 71], rootPc: 4, suffix: "m", motion: { kind: "resolve", fromMidi: 72, toMidi: 71 }, hint: "半音経過のあと、{c:4:m} へ半音下行で着地します" },
];

const unit6Drills: RawDrill[] = [
  {
    meta: {
      unitId: "passing-chords", drillId: "passing-hold-top", title: "1. 上の声を止める（IV – IV/3 – ii）",
      summary: "上の3声を同じ高さに保ち、ベースだけを経過させます", tonality: "major", defaultKeys: [5, 0, 7],
      principle: "上の声を止めたパッシング",
    },
    baseKey: 0, steps: u6Hold,
    examples: [
      { id: "A", title: "上の声を止める（{c:5:} – {c:5:}/{p:69} – {c:2:m}）", steps: u6Hold },
      { id: "B", title: "上の声も動かす（{c:5:} – {c:0:}/{p:52} – {c:2:m}）", steps: u6Move },
    ],
  },
  {
    meta: {
      unitId: "passing-chords", drillId: "passing-move-top", title: "2. 上の声も動かす（IV – I/3 – ii）",
      summary: "ベースと上声を一緒に動かして、内声の連動を体感します", tonality: "major", defaultKeys: [5, 0, 7],
      principle: "上声も動かすパッシング",
    },
    baseKey: 0, steps: u6Move,
    examples: [
      { id: "A", title: "上の声を止める（{c:5:} – {c:5:}/{p:69} – {c:2:m}）", steps: u6Hold },
      { id: "B", title: "上の声も動かす（{c:5:} – {c:0:}/{p:52} – {c:2:m}）", steps: u6Move },
    ],
  },
  {
    meta: {
      unitId: "passing-chords", drillId: "chromatic-dim-shape", title: "3. 半音経過の減7（ii – ♯iidim7 – iii）",
      summary: "半音上行のベースを減7の形でつなぎます（仕組みは Unit 8）", tonality: "major", defaultKeys: [5, 0, 7],
      principle: "半音経過の減7",
    },
    baseKey: 0, steps: u6Dim,
    examples: [
      { id: "A", title: "減7を挟まない（{c:2:m} – {c:4:m}）", steps: [u6Dim[0]!, { degreeLabel: "iii", notes: [52, 64, 67, 71], rootPc: 4, suffix: "m", hint: "半音経過なしで {c:4:m} へ" }] },
      { id: "B", title: "半音経過の減7を挟む（{c:2:m} – {c:3#:dim7} – {c:4:m}）", steps: u6Dim },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 7: borrowed chords */

const u7Iv: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "I を押さえます" },
  { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", hint: "長調の IV を押さえます" },
  { degreeLabel: "iv", notes: [53, 68, 72, 77], rootPc: 5, suffix: "m", motion: { kind: "contrary", fromMidi: 69, toMidi: 68 }, hint: "3度だけを半音下げると、同主短調の iv になります" },
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "借用した色を残したまま I へ戻ります" },
];

const u7Borrowed: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "I を押さえます" },
  {
    degreeLabel: "♭VI", notes: [44, 68, 72, 75], rootPc: 8, suffix: "", rootSpellHint: "flat", requiredPcs: [8, 0, 3],
    motion: { kind: "common", fromMidi: 72, toMidi: 72 }, hint: "同主短調から借りた ♭VI です。{n:72} を共通音に残します",
  },
  {
    degreeLabel: "♭VII", notes: [46, 65, 70, 74], rootPc: 10, suffix: "", rootSpellHint: "flat", requiredPcs: [10, 2, 5],
    motion: { kind: "contrary", fromMidi: 68, toMidi: 70 }, hint: "同じく借用の ♭VII で、上声は上行します",
  },
  { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", motion: { kind: "resolve", fromMidi: 70, toMidi: 72 }, hint: "借用終止から I へ戻ります" },
];

const unit7Drills: RawDrill[] = [
  {
    meta: {
      unitId: "borrowed-chords", drillId: "borrowed-iv", title: "1. サブドミナント・マイナー（I – IV – iv – I）",
      summary: "IV の3度だけを半音下げて、同主短調の iv を借ります", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "同主短調の iv",
    },
    baseKey: 0, steps: u7Iv,
    examples: [
      { id: "A", title: "純ダイアトニック（{tonic} – {c:5:} – {c:7:} – {tonic}）", steps: [
        { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "V", notes: [43, 67, 71, 74], rootPc: 7, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "ダイアトニックのまま" },
      ] },
      { id: "B", title: "同主短調から借用（{tonic} – {c:5:} – {c:5:m} – {tonic}）", steps: u7Iv },
    ],
  },
  {
    meta: {
      unitId: "borrowed-chords", drillId: "borrowed-bvi-bvii", title: "2. 借用終止（I – ♭VI – ♭VII – I）",
      summary: "♭VI と ♭VII を借りて、明るいまま暗い色を差します", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "同主短調の ♭VI・♭VII",
    },
    baseKey: 0, steps: u7Borrowed,
    examples: [
      { id: "A", title: "純ダイアトニック（{tonic} – {c:5:} – {c:7:} – {tonic}）", steps: [
        { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "V", notes: [43, 67, 71, 74], rootPc: 7, suffix: "", hint: "ダイアトニックのまま" },
        { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", hint: "ダイアトニックのまま" },
      ] },
      { id: "B", title: "同主短調から借用（{tonic} – {c:8b:} – {c:10b:} – {tonic}）", steps: u7Borrowed },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 8: the 7th cycle */

const u8Remaining: readonly RawStep[] = [
  { degreeLabel: "Im(maj7)", notes: [48, 63, 67, 71], rootPc: 0, suffix: "m(maj7)", requiresFreshStrike: true, hint: "短3度と長7度を同時に含む、緊張した響きです" },
  { degreeLabel: "Idim7", notes: [48, 63, 66, 69], rootPc: 0, suffix: "dim7", requiresFreshStrike: true, motion: { kind: "common", fromMidi: 63, toMidi: 63 }, hint: "減7は4つの音が等間隔で並びます" },
  { degreeLabel: "Imaj7♯5", notes: [48, 64, 68, 71], rootPc: 0, suffix: "maj7♯5", requiresFreshStrike: true, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "長7度を保ったまま5度を半音上げた響きです" },
];

const u8Cycle: readonly RawStep[] = [
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "完全形（1-3-5-7）から始めます" },
  {
    degreeLabel: "IVmaj7", notes: [53, 64, 65, 69], rootPc: 5, suffix: "maj7", requiredPcs: [5, 9, 4], forbiddenPcs: [0],
    motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "省略形。5度（{p:72}）を省き、3度と7度を残します",
  },
  {
    degreeLabel: "viiø7", notes: [47, 62, 65, 69], rootPc: 11, suffix: "ø7", requiredPcs: [11, 2, 5, 9],
    motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "完全形。減5度の {p:65} を同じ高さに保ちます",
  },
  {
    degreeLabel: "iii7", notes: [52, 62, 64, 67], rootPc: 4, suffix: "m7", requiredPcs: [4, 7, 2], forbiddenPcs: [11],
    motion: { kind: "common", fromMidi: 62, toMidi: 62 }, hint: "省略形。5度（{p:71}）を省きます",
  },
  { degreeLabel: "vi7", notes: [45, 60, 64, 67], rootPc: 9, suffix: "m7", hint: "完全形。7th は次の和音の3度へ下行します" },
  {
    degreeLabel: "ii7", notes: [50, 60, 62, 65], rootPc: 2, suffix: "m7", requiredPcs: [2, 5, 0], forbiddenPcs: [9],
    motion: { kind: "common", fromMidi: 62, toMidi: 62 }, hint: "省略形。5度（{p:69}）を省きます",
  },
  { degreeLabel: "V7", notes: [43, 59, 62, 65], rootPc: 7, suffix: "7", hint: "完全形。7th の {p:65} が次の I の3度 {p:64} へ解決します" },
  {
    degreeLabel: "Imaj7", notes: [48, 59, 60, 64], rootPc: 0, suffix: "maj7", requiredPcs: [0, 4, 11], forbiddenPcs: [7],
    motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "省略形。第7音を半音下げて着地します",
  },
];

const unit8Drills: RawDrill[] = [
  {
    meta: {
      unitId: "diatonic-7th-cycle", drillId: "remaining-sevenths", title: "1. 残りのセブンス 3 種（m(maj7)・dim7・aug-maj7）",
      summary: "同じルートのまま、m(maj7)・dim7・maj7♯5 を弾き分けます", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "7th の残り3種の響き",
    },
    baseKey: 0, steps: u8Remaining,
    examples: [
      { id: "A", title: "基本の4種（maj7・m7・7・ø7）", steps: [
        { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "maj7" },
        { degreeLabel: "ii7", notes: [50, 60, 65, 69], rootPc: 2, suffix: "m7", hint: "m7" },
        { degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "7" },
        { degreeLabel: "viiø7", notes: [47, 62, 65, 69], rootPc: 11, suffix: "ø7", hint: "ø7" },
      ] },
      { id: "B", title: "残りの3種（m(maj7)・dim7・maj7♯5）", steps: u8Remaining },
    ],
  },
  {
    meta: {
      unitId: "diatonic-7th-cycle", drillId: "cycle-8chords", title: "2. 4度サイクル 8 和音（完全形 ⇄ 省略形）",
      summary: "Imaj7 から4度上行で8和音を巡り、減5度の {p:65} を保ちます", tonality: "major", defaultKeys: [0, 7, 5],
      principle: "第7音の順次下行と 完全形 ⇄ 省略形",
    },
    baseKey: 0, steps: u8Cycle,
    examples: [
      { id: "A", title: "毎回同じ位置へ飛び直す 7th", steps: [
        { degreeLabel: "Imaj7", notes: [48, 52, 55, 59], rootPc: 0, suffix: "maj7", hint: "ルート＋3音を同じ幅で積み直します" },
        { degreeLabel: "IVmaj7", notes: [53, 57, 60, 64], rootPc: 5, suffix: "maj7", hint: "毎回同じ形へ飛び直します" },
        { degreeLabel: "viiø7", notes: [47, 50, 53, 57], rootPc: 11, suffix: "ø7", hint: "毎回同じ形へ飛び直します" },
        { degreeLabel: "iii7", notes: [52, 55, 59, 62], rootPc: 4, suffix: "m7", hint: "毎回同じ形へ飛び直します" },
      ] },
      { id: "B", title: "完全形から始め viiø7 の減5度を保つ交互サイクル", steps: u8Cycle },
    ],
  },
];

/* ---------------------------------------------------------------- Track 2 units */

const UNITS: readonly RawUnit[] = [
  {
    meta: {
      unitId: "triad-inversions", trackId: "T2", title: "第1・第2転回形の機能",
      summary: "3度ベースでベースを順次につなぎ、5度ベースでドミナントを拡張します",
      abSummary: "ルート進行（I-IV-V7-I） vs 転回形入り（I-I/3-IV-I/5-V7-I）",
    },
    drills: unit5Drills,
  },
  {
    meta: {
      unitId: "passing-chords", trackId: "T2", title: "パッシングコードの2手法",
      summary: "上の声を止める型・動かす型・半音経過の減7を弾き分けます",
      abSummary: "上の声を止める（F-F/A-Dm） vs 動かす（F-C/E-Dm）",
    },
    drills: unit6Drills,
  },
  {
    meta: {
      unitId: "borrowed-chords", trackId: "T2", title: "モーダルミクスチャー（借用和音）",
      summary: "同主短調から iv・♭VI・♭VII だけを借りて響きを変えます",
      abSummary: "純ダイアトニック（C-F-G-C） vs 借用（C-F-Fm-C）",
    },
    drills: unit7Drills,
  },
  {
    meta: {
      unitId: "diatonic-7th-cycle", trackId: "T2", title: "7th 全7種と4度上行サイクル",
      summary: "残りの7th 3種を確かめ、完全形 ⇄ 省略形で4度循環を巡ります",
      abSummary: "同じ位置へ飛び直す vs 完全形⇄省略形交互連結",
    },
    drills: unit8Drills,
  },
];

const curriculum = createTrackCurriculum(UNITS);

export function getTrack2Units(): readonly HarmonyUnitMeta[] {
  return curriculum.getUnits();
}

export function getTrack2Drill(unitId: string, drillId: string): HarmonyDrillMeta | undefined {
  return curriculum.getDrillMeta(unitId, drillId);
}

export function allTrack2Drills(): readonly HarmonyDrillMeta[] {
  return curriculum.allDrills();
}

export function getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  return curriculum.getDrillSpec(unitId, drillId, key);
}

export { curriculum as track2Curriculum };
