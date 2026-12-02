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

const u5Canon: readonly RawStep[] = [
  { degreeLabel: "I", notes: [60, 67, 72, 76], rootPc: 0, suffix: "", hint: "左手は {p:60} から、メジャースケールを1音ずつ下ります" },
  { degreeLabel: "V/3", notes: [59, 67, 71, 74], rootPc: 7, suffix: "", bassPc: 11, slashBassPc: 11, motion: { kind: "common", fromMidi: 67, toMidi: 67 }, hint: "ベースを {p:59} へ下げ、上声の {p:67} はそのまま残します" },
  { degreeLabel: "vi", notes: [57, 64, 69, 72], rootPc: 9, suffix: "m", hint: "左手は {p:57}。右手は共通音を残して近くへ動かします" },
  { degreeLabel: "iii/3", notes: [55, 64, 67, 71], rootPc: 4, suffix: "m", bassPc: 7, slashBassPc: 7, hint: "左手は {p:55}。転回形で上声を近くに保ちます" },
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "左手は {p:53} へ。右手は {p:72} を残します" },
  { degreeLabel: "I/3", notes: [52, 64, 67, 72], rootPc: 0, suffix: "", bassPc: 4, slashBassPc: 4, hint: "左手は {p:52}。第1転回形で下行を続けます" },
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "左手は {p:50}。ここから {p:55} へ上がります" },
  { degreeLabel: "V7", notes: [55, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "左手は {p:55}。第5音を省いた4声で着地を準備します" },
  { degreeLabel: "I", notes: [60, 64, 67, 72], rootPc: 0, suffix: "", hint: "左手は {p:60} へ戻って終えます" },
];

const u5Drill4: RawDrill = {
  meta: {
    unitId: "triad-inversions", drillId: "canon-descending-bass", title: "4. カノン型の下行ベース（I – V/3 – vi – iii/3 – IV – I/3 – ii7 – V7 – I）",
    summary: "左手がスケールを1音ずつ下り、右手は共通音を残して近くへ動きます", tonality: "major", defaultKeys: [0, 7, 10],
    principle: "下行ベースと転回形の連結",
  },
  baseKey: 0, steps: u5Canon, bassEnvelope: "phrase",
  examples: [
    { id: "A", title: "すべてルート位置で跳躍する進行", steps: [
      { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
      { degreeLabel: "V", notes: [55, 59, 62, 67], rootPc: 7, suffix: "", hint: "ルート位置で押さえます" },
      { degreeLabel: "vi", notes: [57, 60, 64, 69], rootPc: 9, suffix: "m", hint: "ルート位置で押さえます" },
      { degreeLabel: "iii", notes: [52, 55, 59, 64], rootPc: 4, suffix: "m", hint: "ルート位置で押さえます" },
      { degreeLabel: "IV", notes: [53, 57, 60, 65], rootPc: 5, suffix: "", hint: "ルート位置で押さえます" },
      { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
      { degreeLabel: "ii7", notes: [50, 53, 57, 60], rootPc: 2, suffix: "m7", hint: "ルート位置で押さえます" },
      { degreeLabel: "V7", notes: [55, 59, 62, 65], rootPc: 7, suffix: "7", hint: "ルート位置で押さえます" },
      { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置へ戻ります" },
    ] },
    { id: "B", title: "転回形で左手がスケール下行する進行", steps: u5Canon },
  ],
};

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
  u5Drill4,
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

/* ---------------------------------------------------------------- Unit 18: pedals and line clichés */

const u18TonicB: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "左手の {p:48} を保ったまま押さえます" },
  { degreeLabel: "IV/I", notes: [48, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "左手の {p:48} を動かさず、右手だけ IV の構成音へ" },
  { degreeLabel: "V/I", notes: [48, 62, 67, 71], rootPc: 7, suffix: "", bassPc: 0, slashBassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "左手の {p:48} を保ち、{c:7:} の濁りを聴きます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "左手の {p:48} のまま I へ戻ります" },
];
const u18TonicA: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置で押さえます" },
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "左手は {p:53} へ動きます" },
  { degreeLabel: "V", notes: [55, 62, 67, 71], rootPc: 7, suffix: "", hint: "左手は {p:55} へ動きます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "ルート位置へ戻ります" },
];

const u18DominantB: readonly RawStep[] = [
  { degreeLabel: "IV/V", notes: [55, 65, 69, 72], rootPc: 5, suffix: "", bassPc: 7, slashBassPc: 7, motion: { kind: "common", fromMidi: 55, toMidi: 55 }, hint: "左手の {p:55} を残したまま {c:5:} を重ねます" },
  { degreeLabel: "V7", notes: [55, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "common", fromMidi: 55, toMidi: 55 }, hint: "左手の {p:55} を残したまま {c:7:7} へ" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "最後に左手を {p:48} へ下ろして解決します" },
];
const u18DominantA: readonly RawStep[] = [
  { degreeLabel: "IV", notes: [53, 65, 69, 72], rootPc: 5, suffix: "", hint: "ルート位置で押さえます" },
  { degreeLabel: "V7", notes: [55, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "ルート位置で押さえます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "主和音へ解決します" },
];

const u18MinorB: readonly RawStep[] = [
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "低い {p:48} を保ったまま押さえます" },
  { degreeLabel: "i(maj7)", notes: [48, 63, 67, 71], rootPc: 0, suffix: "m(maj7)", bassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "内声の {p:72} が {p:71} へ半音下がります" },
  { degreeLabel: "i7", notes: [48, 63, 67, 70], rootPc: 0, suffix: "m7", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "同じ声部が {p:70} へ半音下がります" },
  { degreeLabel: "i6", notes: [48, 63, 67, 69], rootPc: 0, suffix: "m6", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "同じ声部が {p:69} へ下がり、{c:0:m} の色が変わります" },
];
const u18MinorA: readonly RawStep[] = [
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "低い {p:48} を保ったまま押さえます" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "同じ形を保ちます" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "同じ形を保ちます" },
  { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "4ステップ目の着地を揃えます" },
];

const u18MajorB: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 52, 55, 67], rootPc: 0, suffix: "", hint: "左手の {p:48} を保ちます" },
  { degreeLabel: "Iaug", notes: [48, 52, 56, 68], rootPc: 0, suffix: "aug", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "上の声が {p:67} から {p:68} へ半音上がります" },
  { degreeLabel: "I6", notes: [48, 52, 57, 69], rootPc: 0, suffix: "6", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "同じ声が {p:69} へ上がります" },
  { degreeLabel: "I7", notes: [48, 52, 58, 70], rootPc: 0, suffix: "7", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "同じ声が {p:70} へ。ここから {c:5:} へ解決します" },
  { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", motion: { kind: "resolve", fromMidi: 70, toMidi: 69 }, hint: "{p:70} が {p:69} へ半音下がり、{c:5:} へ着地します" },
];
const u18MajorA: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 52, 55, 67], rootPc: 0, suffix: "", hint: "左手の {p:48} を保ちます" },
  { degreeLabel: "I", notes: [48, 52, 55, 67], rootPc: 0, suffix: "", hint: "同じ形を保ちます" },
  { degreeLabel: "I", notes: [48, 52, 55, 67], rootPc: 0, suffix: "", hint: "同じ形を保ちます" },
  { degreeLabel: "I", notes: [48, 52, 55, 67], rootPc: 0, suffix: "", hint: "同じ形を保ちます" },
  { degreeLabel: "IV", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", hint: "IV への到着拍を揃えます" },
];

const unit18Drills: RawDrill[] = [
  {
    meta: {
      unitId: "pedal-and-line-cliche", drillId: "tonic-pedal", title: "1. トニックペダル（I – IV/I – V/I – I）",
      summary: "左手の主音を保ったまま、右手だけで IV と V を重ねます", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "I ペダル上の IV・V",
    },
    baseKey: 0, steps: u18TonicB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "左手がルート移動する（I – IV – V – I）", steps: u18TonicA },
      { id: "B", title: "左手を I に固定する（I – IV/I – V/I – I）", steps: u18TonicB },
    ],
  },
  {
    meta: {
      unitId: "pedal-and-line-cliche", drillId: "dominant-pedal", title: "2. ドミナントペダル（IV/V – V7 – I）",
      summary: "左手の V 音を最初の2つで残し、最後に I へ下ろします", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "V ペダル上の IV",
    },
    baseKey: 0, steps: u18DominantB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "IV – V7 – I（左手はルート移動）", steps: u18DominantA },
      { id: "B", title: "IV/V – V7 – I（左手の V を残す）", steps: u18DominantB },
    ],
  },
  {
    meta: {
      unitId: "pedal-and-line-cliche", drillId: "minor-line-cliche", title: "3. マイナー・ラインクリシェ（i – i(maj7) – i7 – i6）",
      summary: "低い i を保ったまま、内声が半音ずつ下降します", tonality: "minor", defaultKeys: [0, 9, 2],
      principle: "i 上の半音下行ライン",
    },
    baseKey: 0, steps: u18MinorB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "動かない i（i – i – i – i）", steps: u18MinorA },
      { id: "B", title: "内声が半音下降する（i – i(maj7) – i7 – i6）", steps: u18MinorB },
    ],
  },
  {
    meta: {
      unitId: "pedal-and-line-cliche", drillId: "major-line-cliche", title: "4. メジャー・ラインクリシェ（I – Iaug – I6 – I7 – IV）",
      summary: "上の声が G–G♯–A–B♭ と半音上行し、C7 → F で B♭→A へ解決します", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "I 上の半音上行ライン",
    },
    baseKey: 0, steps: u18MajorB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "動かない I（I – I – I – I – IV）", steps: u18MajorA },
      { id: "B", title: "上の声が半音上行する（I – Iaug – I6 – I7 – IV）", steps: u18MajorB },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 19: diminished chords */

const u19AscendingB: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "I から半音上の減7を通って ii7 へ向かいます" },
  { degreeLabel: "♯Idim7", notes: [49, 64, 67, 70], rootPc: 1, suffix: "dim7", rootSpellHint: "sharp", requiredPcs: [1, 4, 7, 10], bassPc: 1, motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "ベースが {p:48} から {p:49} へ半音上がります" },
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ベースがさらに {p:50} へ上がって着地します" },
];
const u19AscendingA: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "I を押さえます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "I のまま保ちます" },
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ii7 へ着地します" },
];

const u19DescendingB: readonly RawStep[] = [
  { degreeLabel: "iii7", notes: [52, 67, 71, 74], rootPc: 4, suffix: "m7", hint: "iii7 から半音下の減7を通って ii7 へ下ります" },
  { degreeLabel: "♭iiidim7", notes: [51, 66, 69, 72], rootPc: 3, suffix: "dim7", rootSpellHint: "flat", requiredPcs: [3, 6, 9, 0], bassPc: 3, motion: { kind: "common", fromMidi: 69, toMidi: 69 }, hint: "後半2和音で上声の {p:69} と {p:72} を同じ高さに残します" },
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", motion: { kind: "common", fromMidi: 69, toMidi: 69 }, hint: "共通音を残したまま、ベースだけが {p:50} へ下がります" },
];
const u19DescendingA: readonly RawStep[] = [
  { degreeLabel: "iii7", notes: [52, 67, 71, 74], rootPc: 4, suffix: "m7", hint: "iii7 を押さえます" },
  { degreeLabel: "iii7", notes: [52, 67, 71, 74], rootPc: 4, suffix: "m7", hint: "iii7 のまま保ちます" },
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ii7 へ着地します" },
];

const u19CommonB: readonly RawStep[] = [
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "ルート {p:48} を保ったまま押さえます" },
  { degreeLabel: "Idim7", notes: [48, 63, 66, 69], rootPc: 0, suffix: "dim7", requiredPcs: [0, 3, 6, 9], bassPc: 0, motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "ルートを保ち、周りの声だけを動かします" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", motion: { kind: "common", fromMidi: 48, toMidi: 48 }, hint: "同じルートのまま元の響きへ戻ります" },
];
const u19CommonA: readonly RawStep[] = [
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "Imaj7 を押さえます" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "Imaj7 のまま保ちます" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "元の響きへ戻ります" },
];

const unit19Drills: RawDrill[] = [
  {
    meta: {
      unitId: "passing-diminished", drillId: "ascending-dim7", title: "1. 上行パッシング dim7（I – ♯Idim7 – ii7）",
      summary: "半音上行するベースで、I から ii7 へ滑らかにつなぎます", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "上行の半音経過",
    },
    baseKey: 0, steps: u19AscendingB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "I – I – ii7（同拍数）", steps: u19AscendingA },
      { id: "B", title: "I – ♯Idim7 – ii7（半音上行）", steps: u19AscendingB },
    ],
  },
  {
    meta: {
      unitId: "passing-diminished", drillId: "descending-dim7", title: "2. 下行パッシング dim7（iii7 – ♭iiidim7 – ii7）",
      summary: "半音下行するベースと、後半2和音の共通音を両立させます", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "下行の半音経過と共通音",
    },
    baseKey: 0, steps: u19DescendingB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "iii7 – iii7 – ii7（同拍数）", steps: u19DescendingA },
      { id: "B", title: "iii7 – ♭iiidim7 – ii7（半音下行＋共通音）", steps: u19DescendingB },
    ],
  },
  {
    meta: {
      unitId: "passing-diminished", drillId: "common-tone-dim7", title: "3. 共通音ディミニッシュ（Imaj7 – Idim7 – Imaj7）",
      summary: "ルートを保ったまま周囲の声を動かし、元の響きへ戻る装飾和音です", tonality: "major", defaultKeys: [0, 7, 10],
      principle: "共通音を軸にした装飾",
    },
    baseKey: 0, steps: u19CommonB, bassEnvelope: "phrase",
    examples: [
      { id: "A", title: "Imaj7 – Imaj7 – Imaj7", steps: u19CommonA },
      { id: "B", title: "Imaj7 – Idim7 – Imaj7", steps: u19CommonB },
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
  {
    meta: {
      unitId: "pedal-and-line-cliche", trackId: "T2", title: "ペダルポイントとラインクリシェ",
      summary: "ペダル音を保つ聴き比べと、半音で動く内声のラインを作ります",
      abSummary: "左手のルート移動 vs ペダル固定（I – IV/I – V/I – I）",
    },
    drills: unit18Drills,
  },
  {
    meta: {
      unitId: "passing-diminished", trackId: "T2", title: "ディミニッシュの使い方 ― 上行・下行・共通音",
      summary: "減7和音を上行・下行の経過と、共通音を残す装飾として使います",
      abSummary: "減7を挟まない vs 半音経過・共通音で挟む",
    },
    drills: unit19Drills,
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
