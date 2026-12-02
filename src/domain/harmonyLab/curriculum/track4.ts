/**
 * P27-03: Track 4 (Units 13–17, 14 drills) — jazz tonic voicings, dominant tensions, 7sus4 / 7♯9 and secondary
 * dominants, the tritone substitution, and the chromatic tension scales. Written once in C, transposed by the builder.
 */
import { createTrackCurriculum, omittedFifth, type DrillSpec, type RawDrill, type RawStep, type RawUnit } from "./builder";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta } from "../types";

/* ---------------------------------------------------------------- Unit 13: jazz tonic voicings */

const cMajor = (): RawStep => ({ degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "素の I を押さえます" });

const u13TonicSix: readonly RawStep[] = [
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ii7 から ii-V を始めます" },
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "common", fromMidi: 72, toMidi: 72 }, hint: "第5音を省いた V7 です" },
  { degreeLabel: "I6", notes: [48, 64, 67, 69], rootPc: 0, suffix: "6", requiredPcs: [0, 4, 9], motion: { kind: "resolve", fromMidi: 71, toMidi: 69 }, hint: "3度のかわりに長6度を残すと、開いた終止になります" },
];

const u13MinorSix: readonly RawStep[] = [
  { degreeLabel: "iiø7", notes: [50, 65, 68, 72], rootPc: 2, suffix: "m7♭5", hint: "短調の ii は減5度を持ちます" },
  { degreeLabel: "V7♭9", notes: [43, 59, 65, 68], rootPc: 7, suffix: "7♭9", forbiddenPcs: omittedFifth(7), motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "マイナー解決に向く♭9 を含む V7 です" },
  { degreeLabel: "im6", notes: [48, 63, 67, 69], rootPc: 0, suffix: "m6", motion: { kind: "resolve", fromMidi: 68, toMidi: 69 }, hint: "♭9 を長6度へ上げると、メロディックマイナー由来の m6 になります" },
];

const u13SixNine: readonly RawStep[] = [
  { degreeLabel: "ii9", notes: [50, 64, 65, 72], rootPc: 2, suffix: "m9", hint: "9度を含む ii9 から始めます" },
  { degreeLabel: "V13", notes: [43, 65, 71, 76], rootPc: 7, suffix: "13", motion: { kind: "resolve", fromMidi: 64, toMidi: 65 }, hint: "13度を含む V13 で、上の響きを厚くします" },
  { degreeLabel: "I6/9", notes: [48, 64, 69, 74], rootPc: 0, suffix: "6/9", motion: { kind: "resolve", fromMidi: 76, toMidi: 74 }, hint: "{n:64}-{n:69}-{n:74} の4度積みで、開放的に閉じます" },
];

const unit13Drills: RawDrill[] = [
  {
    meta: {
      unitId: "jazz-tonic-voicings", drillId: "tonic-six", title: "1. メジャー 6 終止（ii7 – V7 – I6）",
      summary: "3度のかわりに長6度を残す、ジャズの I6 終止です", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "I6 の長6度",
    },
    baseKey: 0, steps: u13TonicSix,
    examples: [
      { id: "A", title: "クラシック終止（{c:2:m7} – {c:7:7} – {c:0:}）", steps: [u13TonicSix[0]!, u13TonicSix[1]!, cMajor()] },
      { id: "B", title: "ジャズ開放終止（{c:2:m9} – {c:7:13} – {c:0:6/9}）", steps: u13SixNine },
    ],
  },
  {
    meta: {
      unitId: "jazz-tonic-voicings", drillId: "minor-melodic-six", title: "2. マイナー m6 終止（iiø7 – V7♭9 – im6）",
      summary: "メロディックマイナー由来の長6度を持つ im6 を弾きます", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "im6 の長6度（自然短音階の♭6 ではない）",
    },
    baseKey: 0, steps: u13MinorSix,
    examples: [
      { id: "A", title: "自然短音階の im（{c:2:m7♭5} – {c:7:7♭9} – {c:0:m}）", steps: [u13MinorSix[0]!, u13MinorSix[1]!, { degreeLabel: "im", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", hint: "♭6 を持つ自然短音階の i" }] },
      { id: "B", title: "長6度の im6（{c:2:m7♭5} – {c:7:7♭9} – {c:0:m6}）", steps: u13MinorSix },
    ],
  },
  {
    meta: {
      unitId: "jazz-tonic-voicings", drillId: "quartal-six-nine", title: "3. 4度積みの開放終止（ii9 – V13 – I6/9）",
      summary: "4度積みの I6/9 で、クォータルな開放感を出します", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "4度積み（クォータル）の I6/9",
    },
    baseKey: 0, steps: u13SixNine,
    examples: [
      { id: "A", title: "Imaj7 で閉じる（{c:2:m9} – {c:7:13} – {c:0:maj7}）", steps: [u13SixNine[0]!, u13SixNine[1]!, { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", hint: "7度を含むトニック" }] },
      { id: "B", title: "I6/9 で開く（{c:2:m9} – {c:7:13} – {c:0:6/9}）", steps: u13SixNine },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 14: dominant tensions */

const u14MajorTensions: readonly RawStep[] = [
  { degreeLabel: "ii9", notes: [50, 64, 65, 72], rootPc: 2, suffix: "m9", hint: "ii9 で9度を含む響きを作ります" },
  { degreeLabel: "V13", notes: [43, 65, 71, 76], rootPc: 7, suffix: "13", motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "メジャー解決に向く13度の V13 です" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "第7音 {n:65} を半音下げて Imaj7 の3度へ解決します" },
];

const u14MinorTensions: readonly RawStep[] = [
  { degreeLabel: "iiø7", notes: [50, 65, 68, 72], rootPc: 2, suffix: "m7♭5", hint: "短調の ii は減5度を持ちます" },
  { degreeLabel: "V7♭13", notes: [43, 65, 71, 75], rootPc: 7, suffix: "7♭13", forbiddenPcs: omittedFifth(7), motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "マイナー解決に向く♭13 の V7 です" },
  { degreeLabel: "im6/9", notes: [48, 63, 69, 74], rootPc: 0, suffix: "m6/9", motion: { kind: "resolve", fromMidi: 75, toMidi: 74 }, hint: "♭13 を9度へ替えて、im6/9 に着地します" },
];

const u14Loop: readonly RawStep[] = [
  ...u14MajorTensions,
  {
    degreeLabel: "下の ii9", notes: [49, 63, 64, 71], rootPc: 1, suffix: "m9", spellKeyShift: -1,
    motion: { kind: "common", fromMidi: 71, toMidi: 71 }, hint: "半音下の {this} へ、共通音 {n:71} を残して移ります",
  },
  {
    degreeLabel: "下の V13", notes: [42, 64, 70, 75], rootPc: 6, suffix: "13", spellKeyShift: -1,
    motion: { kind: "resolve", fromMidi: 63, toMidi: 64 }, hint: "半音下のキーの V13（{this}）です",
  },
  {
    degreeLabel: "下の Imaj7", notes: [47, 63, 66, 70], rootPc: 11, suffix: "maj7", spellKeyShift: -1,
    motion: { kind: "resolve", fromMidi: 64, toMidi: 63 }, hint: "{this} へ解決し、半音下降ループが1周します",
  },
];

const unit14Drills: RawDrill[] = [
  {
    meta: {
      unitId: "dominant-tensions", drillId: "major-9-13", title: "1. メジャー向きテンション（ii9 – V13 – Imaj7）",
      summary: "9度と13度で、メジャー解決に向く明るいドミナントを作ります", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "メジャー解決の9・13",
    },
    baseKey: 0, steps: u14MajorTensions,
    examples: [
      { id: "A", title: "ナチュラルテンション→メジャー（{c:7:13} → {c:0:maj7}）", steps: [u14MajorTensions[1]!, u14MajorTensions[2]!] },
      { id: "B", title: "フラットテンション→マイナー（{c:7:7♭13} → {c:0:m6/9}）", steps: [u14MinorTensions[1]!, u14MinorTensions[2]!] },
    ],
  },
  {
    meta: {
      unitId: "dominant-tensions", drillId: "minor-b9-b13", title: "2. マイナー向きテンション（iiø7 – V7♭13 – im6/9）",
      summary: "♭9・♭13 で、短調解決に向く暗いドミナントを作ります", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "マイナー解決の♭9・♭13",
    },
    baseKey: 0, steps: u14MinorTensions,
    examples: [
      { id: "A", title: "ナチュラルテンション→メジャー（{c:7:13} → {c:0:maj7}）", steps: [u14MajorTensions[1]!, u14MajorTensions[2]!] },
      { id: "B", title: "フラットテンション→マイナー（{c:7:7♭13} → {c:0:m6/9}）", steps: [u14MinorTensions[1]!, u14MinorTensions[2]!] },
    ],
  },
  {
    meta: {
      unitId: "dominant-tensions", drillId: "chromatic-loop-ii-v", title: "3. 半音下降ループ（ii9 – V13 – Imaj7 → 半音下へ）",
      summary: "ii9-V13-Imaj7 を半音ずつ下げて、キーを移しながら回します", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "半音下降のii-Vループ",
    },
    baseKey: 0, steps: u14Loop,
    examples: [
      { id: "A", title: "1つのキーで完結（{c:2:m9} – {c:7:13} – {c:0:maj7}）", steps: u14MajorTensions },
      { id: "B", title: "半音下のキーへループ（ii9 – V13 – Imaj7 を半音下で）", steps: u14Loop },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 15: 7sus4, 7♯9 and V of V */

const u15NineSus4: readonly RawStep[] = [
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ii7 から始めます" },
  { degreeLabel: "V9sus4", notes: [43, 65, 69, 72], rootPc: 7, suffix: "9sus4", motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "{c:7:} ベース上に {p:65} トライアド（{p:65}-{p:69}-{p:72}）を載せた IV/V 構造です" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", motion: { kind: "resolve", fromMidi: 69, toMidi: 67 }, hint: "9度の {n:69} を {n:67} へ下げて、Imaj7 に着地します" },
];

const u15Sharp9: readonly RawStep[] = [
  {
    degreeLabel: "V7♯9", notes: [43, 59, 65, 70], rootPc: 7, suffix: "7♯9", forbiddenPcs: omittedFifth(7),
    hint: "♯9（{n:70}）を含む、緊張の強い V7 です",
  },
  {
    degreeLabel: "V7♭9", notes: [43, 59, 65, 68], rootPc: 7, suffix: "7♭9", forbiddenPcs: omittedFifth(7),
    motion: { kind: "resolve", fromMidi: 70, toMidi: 68 },
    hint: "♯9 を♭9 へ半音下げます（{n:70} → {n:68}）",
  },
  {
    degreeLabel: "i", notes: [48, 60, 63, 67], rootPc: 0, suffix: "m",
    motion: { kind: "resolve", fromMidi: 68, toMidi: 67 }, hint: "♭9 をさらに5度の {n:67} へ下げて、短調 i に着地します",
  },
];

const u15Secondary: readonly RawStep[] = [
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", hint: "I から始めます" },
  { degreeLabel: "V7/V", notes: [50, 62, 66, 72], rootPc: 2, suffix: "7", forbiddenPcs: omittedFifth(2), motion: { kind: "resolve", fromMidi: 66, toMidi: 67 }, hint: "{c:7:} の V7（{c:2:7}）を借用し、導音 {n:66} を {n:67} へ上げます" },
  { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), motion: { kind: "resolve", fromMidi: 72, toMidi: 71 }, hint: "本来の V7 で、第7音 {n:65} を {n:64} へ下げます" },
  { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", motion: { kind: "resolve", fromMidi: 71, toMidi: 72 }, hint: "導音 {n:71} を {n:72} へ上げて I に着地します" },
];

const unit15Drills: RawDrill[] = [
  {
    meta: {
      unitId: "sus4-sharp9-and-secondary", drillId: "nine-sus4-polychord", title: "1. 9sus4（IV/V 構造：{c:2:m7} – {c:7:9sus4} – {c:0:maj7}）",
      summary: "{c:7:} ベース上に {p:65} トライアドを載せた 9sus4 で、ドミナントを厚くします", tonality: "major", defaultKeys: [0, 10, 5],
      principle: "9sus4（IV/V 構造）",
    },
    baseKey: 0, steps: u15NineSus4,
    examples: [
      { id: "A", title: "通常の {c:2:m7} – {c:7:7} – {c:0:}", steps: [u15NineSus4[0]!, { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "通常の V7" }, cMajor()] },
      { id: "B", title: "{c:2:m7} – {c:7:9sus4} – {c:0:maj7}", steps: u15NineSus4 },
    ],
  },
  {
    meta: {
      unitId: "sus4-sharp9-and-secondary", drillId: "sharp9-to-b9", title: "2. 7♯9 → 7♭9 → i（♯9→♭9→5 の半音下行）",
      summary: "トップラインを A♯4 → A♭4 → G4 と半音ずつ下げます", tonality: "major", defaultKeys: [0, 10, 5],
      principle: "♯9→♭9→5 の下行ライン",
    },
    baseKey: 0, steps: u15Sharp9,
    examples: [
      { id: "A", title: "メジャー解決（{c:7:7♯9} – {c:0:}）", steps: [u15Sharp9[0]!, cMajor()] },
      { id: "B", title: "マイナー解決（{c:7:7♯9} – {c:7:7♭9} – {c:0:m}）", steps: u15Sharp9 },
    ],
  },
  {
    meta: {
      unitId: "sus4-sharp9-and-secondary", drillId: "secondary-dominant-v-of-v", title: "3. セカンダリー V7/V（I – V7/V – V7 – I）",
      summary: "V の V7 を借りて、ドミナントを二重に重ねます", tonality: "major", defaultKeys: [0, 10, 5],
      principle: "セカンダリードミナント V7/V",
    },
    baseKey: 0, steps: u15Secondary,
    examples: [
      { id: "A", title: "V7/V を使わない（I – V7 – I）", steps: [u15Secondary[0]!, u15Secondary[2]!, u15Secondary[3]!] },
      { id: "B", title: "V7/V を使う（I – V7/V – V7 – I）", steps: u15Secondary },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 16: tritone substitution */

const u16TensionPairs: readonly RawStep[] = [
  { degreeLabel: "V13", notes: [43, 65, 71, 76], rootPc: 7, suffix: "13", hint: "{c:7:} ベースの V13 です" },
  { degreeLabel: "♭II7♯9", notes: [49, 65, 71, 76], rootPc: 1, suffix: "7♯9", rootSpellHint: "flat", motionLabel: "上声固定", motionKind: "common", hint: "最低音だけを {p:49} へ替えると、{n:76} は13度から♯9へ読み替わります" },
  { degreeLabel: "V7♭13", notes: [43, 65, 71, 75], rootPc: 7, suffix: "7♭13", forbiddenPcs: omittedFifth(7), hint: "{c:7:} ベースの V7♭13 です" },
  { degreeLabel: "♭II9", notes: [49, 65, 71, 75], rootPc: 1, suffix: "9", rootSpellHint: "flat", motionLabel: "上声固定", motionKind: "common", hint: "{n:75} は♭13からナチュラル9へ読み替わります" },
];

const u16Cadence: readonly RawStep[] = [
  { degreeLabel: "ii7", notes: [50, 65, 69, 72], rootPc: 2, suffix: "m7", hint: "ii7 から始めます" },
  { degreeLabel: "♭II9", notes: [49, 65, 71, 75], rootPc: 1, suffix: "9", rootSpellHint: "flat", motion: { kind: "common", fromMidi: 65, toMidi: 65 }, hint: "V7 のかわりに♭II9 を置くと、ベースが半音で下降します" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", motion: { kind: "common", fromMidi: 71, toMidi: 71 }, hint: "共通音 {n:71} を保ったまま Imaj7 へ着地します" },
];

const unit16Drills: RawDrill[] = [
  {
    meta: {
      unitId: "tritone-substitution", drillId: "tritone-tension-pairs", title: "1. 上声同一・テンション読み替え（V13→♭II7♯9／V7♭13→♭II9）",
      summary: "上声3音を1音も動かさず、最低音だけを♭IIへ差し替えます", tonality: "major", defaultKeys: [0, 5, 10],
      principle: "上声固定のトライトーン代理",
    },
    baseKey: 0, steps: u16TensionPairs,
    examples: [
      { id: "A", title: "通常の V13 → I6/9", steps: [u16TensionPairs[0]!, { degreeLabel: "I6/9", notes: [48, 64, 69, 74], rootPc: 0, suffix: "6/9", hint: "{c:7:13} から I6/9 へ" }] },
      { id: "B", title: "上声維持でベースだけ差し替え（♭II7♯9 → I6/9）", steps: [u16TensionPairs[1]!, { degreeLabel: "I6/9", notes: [48, 64, 69, 74], rootPc: 0, suffix: "6/9", hint: "上声を保ったまま I6/9 へ" }] },
    ],
  },
  {
    meta: {
      unitId: "tritone-substitution", drillId: "tritone-ii-bii7-i", title: "2. 半音下降ベース（ii7 – ♭II7 – Imaj7）",
      summary: "2 - ♭2 - 1 の半音下降ベースで、裏コードの終止を作ります", tonality: "major", defaultKeys: [0, 5, 10],
      principle: "♭II7 の半音下降ベース",
    },
    baseKey: 0, steps: u16Cadence,
    examples: [
      { id: "A", title: "通常の ii7 – V7 – Imaj7", steps: [u16Cadence[0]!, { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "通常の V7" }, u16Cadence[2]!] },
      { id: "B", title: "裏コード代理 ii7 – ♭II9 – Imaj7", steps: u16Cadence },
    ],
  },
];

/* ---------------------------------------------------------------- Unit 17: chromatic tension scales */

const u17Diminished: readonly RawStep[] = [
  {
    degreeLabel: "V7", notes: [43, 65, 67, 71, 74], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5],
    hint: "素の V7 から始めます",
  },
  {
    degreeLabel: "V13♭9", notes: [43, 65, 68, 71, 76], rootPc: 7, suffix: "13♭9", requiredPcs: [7, 11, 5, 8, 4],
    forbiddenPcs: [2, 9], motion: { kind: "resolve", fromMidi: 67, toMidi: 68 },
    hint: "{p:67} を {p:68}（♭9）、{p:74} を {p:76}（13）へ上げます",
  },
  {
    degreeLabel: "Imaj7", notes: [48, 64, 67, 71, 76], rootPc: 0, suffix: "maj7", requiredPcs: [0, 4, 7, 11],
    motion: { kind: "resolve", fromMidi: 68, toMidi: 67 },
    hint: "{p:68} を {p:67} へ、{p:65} を {p:64} へ下げて Imaj7 に着地します",
  },
];

const u17Altered: readonly RawStep[] = [
  {
    degreeLabel: "V7(♯9♭13)", notes: [43, 59, 63, 65, 67, 70], rootPc: 7, suffix: "7♯9♭13",
    upperTriadRootPc: 3, requiredPcs: [7, 11, 5, 3, 10], forbiddenPcs: [2, 9],
    hint: "3度 {p:59} と 7度 {p:65} の上に、{p:63} の三和音（{p:63}-{p:67}-{p:70}）を重ねます",
  },
  {
    degreeLabel: "V7alt", notes: [43, 59, 61, 65, 68], rootPc: 7, suffix: "7alt",
    upperTriadRootPc: 1, requiredPcs: [7, 11, 5, 1, 8], forbiddenPcs: [2, 9],
    motion: { kind: "resolve", fromMidi: 63, toMidi: 61 },
    hint: "三和音を全音下の {p:61}（{p:61}-{p:65}-{p:68}）へ平行に下げます",
  },
  {
    degreeLabel: "I6/9", notes: [48, 57, 62, 64, 67], rootPc: 0, suffix: "6/9", requiredPcs: [0, 4, 7, 9, 2],
    motion: { kind: "resolve", fromMidi: 68, toMidi: 67 },
    hint: "{p:68} を {p:67} へ、{p:61} を {p:62} へ動かして 6/9 に着地します",
  },
];

const u17WholeTone: readonly RawStep[] = [
  { degreeLabel: "V7♯5", notes: [43, 63, 65, 71], rootPc: 7, suffix: "7♯5", forbiddenPcs: omittedFifth(7), hint: "{c:7:} ベースに {p:63}-{p:65}-{p:71} を重ねた全音音階の響きです" },
  { degreeLabel: "Imaj7", notes: [48, 64, 67, 71], rootPc: 0, suffix: "maj7", motion: { kind: "resolve", fromMidi: 63, toMidi: 64 }, hint: "♯5 の E♭4 を半音上げて E4 へ解決します" },
];

const unit17Drills: RawDrill[] = [
  {
    meta: {
      unitId: "chromatic-tension-scales", drillId: "diminished-scale-v7", title: "1. ディミニッシュ色彩（V7 – V13♭9 – Imaj7）",
      summary: "V7 の上に ♭9 と 13 を足し、ディミニッシュ・スケールの響きで Imaj7 へ解決します", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "ディミニッシュ（♭9）色彩",
    },
    baseKey: 0, steps: u17Diminished,
    examples: [
      { id: "A", title: "素の V7 → Imaj7", steps: [u17Diminished[0]!, u17Diminished[2]!] },
      { id: "B", title: "ディミニッシュ色彩（V13♭9 → Imaj7）", steps: [u17Diminished[1]!, u17Diminished[2]!] },
    ],
  },
  {
    meta: {
      unitId: "chromatic-tension-scales", drillId: "altered-two-triads", title: "2. オルタードの 2 トライアド（E♭ → D♭ を V7 の上に）",
      summary: "右手で V7 の3度・7度を保ち、上の三和音を全音下へ平行に動かします", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "オルタードの2トライアド",
    },
    baseKey: 0, steps: u17Altered,
    examples: [
      { id: "A", title: "素の V7 → C6/9", steps: [{ degreeLabel: "V7", notes: [43, 59, 62, 65, 67], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], hint: "素の V7" }, u17Altered[2]!] },
      { id: "B", title: "オルタードの 2 トライアド", steps: [u17Altered[0]!, u17Altered[1]!, u17Altered[2]!] },
    ],
  },
  {
    meta: {
      unitId: "chromatic-tension-scales", drillId: "whole-tone-v7aug", title: "3. ホールトーン色彩（V7♯5 → Imaj7）",
      summary: "♯5 を含む V7 の、中心のない浮遊した響きを聴きます", tonality: "major", defaultKeys: [0, 5, 7],
      principle: "全音音階（V7♯5）の色彩",
    },
    baseKey: 0, steps: u17WholeTone,
    examples: [
      { id: "A", title: "素の V7 → Imaj7", steps: [{ degreeLabel: "V7", notes: [43, 59, 65, 71], rootPc: 7, suffix: "7", forbiddenPcs: omittedFifth(7), hint: "素の V7" }, u17WholeTone[1]!] },
      { id: "B", title: "V7♯5 → Imaj7（全音音階）", steps: u17WholeTone },
    ],
  },
];

/* ---------------------------------------------------------------- Track 4 units */

const UNITS: readonly RawUnit[] = [
  {
    meta: {
      unitId: "jazz-tonic-voicings", trackId: "T4", title: "ジャズトニックと4度積み",
      summary: "6・m6・6/9 の開放的な終止を、4度積みの響きとともに弾きます",
      abSummary: "クラシック終止（Dm7-G7-C） vs ジャズ開放終止（Dm9-G13-C6/9）",
    },
    drills: unit13Drills,
  },
  {
    meta: {
      unitId: "dominant-tensions", trackId: "T4", title: "ドミナントの9・13系テンション",
      summary: "メジャー解決向きの9・13と、マイナー解決向きの♭9・♭13を使い分けます",
      abSummary: "G13→Cmaj7 vs G7♭13→Cm6/9",
    },
    drills: unit14Drills,
  },
  {
    meta: {
      unitId: "sus4-sharp9-and-secondary", trackId: "T4", title: "7sus4・7♯9 とセカンダリードミナント",
      summary: "9sus4・7♯9 の下行ライン・V of V を弾き分けます",
      abSummary: "通常の Dm7-G7-C vs Dm7-G9sus4-Cmaj7",
    },
    drills: unit15Drills,
  },
  {
    meta: {
      unitId: "tritone-substitution", trackId: "T4", title: "トライトーン代理（裏コード）",
      summary: "上声を1音も動かさず、最低音だけを♭IIへ差し替えます",
      abSummary: "ii7-V7-Imaj7 vs ii7-♭II9-Imaj7",
    },
    drills: unit16Drills,
  },
  {
    meta: {
      unitId: "chromatic-tension-scales", trackId: "T4", title: "クロマチック緊張のスケール",
      summary: "ディミニッシュ・オルタード・ホールトーンの緊張を聴いて弾きます",
      abSummary: "素の V7→Imaj7 vs V7alt→C6/9",
    },
    drills: unit17Drills,
  },
];

const curriculum = createTrackCurriculum(UNITS);

export function getTrack4Units(): readonly HarmonyUnitMeta[] {
  return curriculum.getUnits();
}

export function getTrack4Drill(unitId: string, drillId: string): HarmonyDrillMeta | undefined {
  return curriculum.getDrillMeta(unitId, drillId);
}

export function allTrack4Drills(): readonly HarmonyDrillMeta[] {
  return curriculum.allDrills();
}

export function getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  return curriculum.getDrillSpec(unitId, drillId, key);
}

export { curriculum as track4Curriculum };
