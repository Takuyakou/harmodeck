/** P27-02: Track 1 (Units 1–4, 16 drills) — original four-voice progressions, transposed to every key. */
import { createTrackCurriculum, omittedFifth, withMotion, type DrillSpec, type RawDrill, type RawStep, type RawUnit } from "./builder";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta } from "../types";

const I_MAJOR: RawStep = { degreeLabel: "I", notes: [48, 67, 72, 76], rootPc: 0, suffix: "", requiredPcs: [0, 4, 7], hint: "共通音を残して次の和音へつなぎましょう" };
const IV_MAJOR: RawStep = { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", requiredPcs: [5, 9, 0], hint: "バスと上声を反行させましょう" };
const V_MAJOR: RawStep = { degreeLabel: "V", notes: [43, 67, 71, 74], rootPc: 7, suffix: "", requiredPcs: [7, 11, 2], hint: "共通音を保ち、上声を下行させましょう" };
/** P27-03-fix-2 F2: the contrary-motion V — the bass rises F3 → G3 while all three upper voices fall. */
const V_CONTRARY: RawStep = { ...V_MAJOR, notes: [55, 67, 71, 74] };

/** Unit 2 形 1〜3: the 7th (`F5`/`F4`) descends by a semitone in major and a whole tone in minor. */
const MAJOR_FORMS: readonly { id: string; title: string; i: RawStep; v7: RawStep }[] = [
  {
    id: "major-form1", title: "形 1（メジャー）",
    i: I_MAJOR,
    v7: { degreeLabel: "V7", notes: [43, 67, 71, 77], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 77, toMidi: 76 }, hint: "第7音を半音下げて解決しましょう" },
  },
  {
    id: "major-form2", title: "形 2（メジャー）",
    i: { degreeLabel: "I", notes: [48, 60, 64, 67], rootPc: 0, suffix: "", requiredPcs: [0, 4, 7], hint: "共通音を残して次の和音へつなぎましょう" },
    v7: { degreeLabel: "V7", notes: [43, 59, 65, 67], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "第7音を半音下げて解決しましょう" },
  },
  {
    id: "major-form3", title: "形 3（メジャー）",
    i: { degreeLabel: "I", notes: [48, 64, 67, 72], rootPc: 0, suffix: "", requiredPcs: [0, 4, 7], hint: "共通音を残して次の和音へつなぎましょう" },
    v7: { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 65, toMidi: 64 }, hint: "第7音を半音下げて解決しましょう" },
  },
];

const MINOR_FORMS: readonly { id: string; title: string; i: RawStep; v7: RawStep }[] = [
  {
    id: "minor-form1", title: "形 1（マイナー）",
    i: { degreeLabel: "i", notes: [48, 67, 72, 75], rootPc: 0, suffix: "m", requiredPcs: [0, 3, 7], hint: "共通音を残して次の和音へつなぎましょう" },
    v7: { degreeLabel: "V7", notes: [43, 67, 71, 77], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 77, toMidi: 75 }, hint: "第7音を全音下げて解決しましょう" },
  },
  {
    id: "minor-form2", title: "形 2（マイナー）",
    i: { degreeLabel: "i", notes: [48, 60, 63, 67], rootPc: 0, suffix: "m", requiredPcs: [0, 3, 7], hint: "共通音を残して次の和音へつなぎましょう" },
    v7: { degreeLabel: "V7", notes: [43, 59, 65, 67], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 65, toMidi: 63 }, hint: "第7音を全音下げて解決しましょう" },
  },
  {
    id: "minor-form3", title: "形 3（マイナー）",
    i: { degreeLabel: "i", notes: [48, 63, 67, 72], rootPc: 0, suffix: "m", requiredPcs: [0, 3, 7], hint: "共通音を残して次の和音へつなぎましょう" },
    v7: { degreeLabel: "V7", notes: [43, 65, 67, 71], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: [2], motion: { kind: "resolve", fromMidi: 65, toMidi: 63 }, hint: "第7音を全音下げて解決しましょう" },
  },
];

const vTriad: RawStep = { degreeLabel: "V", notes: [43, 67, 71, 74], rootPc: 7, suffix: "", requiredPcs: [7, 11, 2], hint: "5度を加えた V と、省いた V7 を聴き比べます" };

const unit2Drills: RawDrill[] = [...MAJOR_FORMS.map((form): RawDrill => ({
  meta: {
    unitId: "dominant-seventh", drillId: form.id, title: form.title,
    summary: "V7 の第5音を省き、第7音を半音下げて I へ解決します",
    tonality: "major", defaultKeys: [0, 7, 5], principle: "第7音の下行解決と、共通音の保持", shortLabel: `長調 形 ${form.id.slice(-1)}`,
  },
  baseKey: 0,
  steps: [form.i, form.v7, form.i],
  examples: [
    { id: "A", title: "V → I（トライアド）", steps: [vTriad, form.i] },
    { id: "B", title: "V7 → I（5度省略・第7音の解決）", steps: [form.v7, form.i] },
  ],
})), ...MINOR_FORMS.map((form): RawDrill => ({
  meta: {
    unitId: "dominant-seventh", drillId: form.id, title: form.title,
    summary: "短調の V7 は導音を含み、第7音を全音下げて i へ解決します",
    tonality: "minor", defaultKeys: [0, 9, 2], principle: "導音の上行と、第7音の全音下行", shortLabel: `短調 形 ${form.id.slice(-1)}`,
  },
  baseKey: 0,
  steps: [form.i, form.v7, form.i],
  examples: [
    { id: "A", title: "V → i（トライアド）", steps: [vTriad, form.i] },
    { id: "B", title: "V7 → i（5度省略・第7音の解決）", steps: [form.v7, form.i] },
  ],
}))];

// V434-R1 H-31: the pedal examples keep C3 as the lowest note, so the sound and the written slash bass agree.
const IV_C: RawStep = { ...IV_MAJOR, notes: [48, 69, 72, 77], slashBassPc: 0, bassPc: 0 };
const V_C: RawStep = { ...V_MAJOR, notes: [48, 67, 71, 74], slashBassPc: 0, bassPc: 0 };

const em: RawStep = { degreeLabel: "iii", notes: [52, 64, 67, 71], rootPc: 4, suffix: "m", requiredPcs: [4, 7, 11], hint: "共通音を保ちます" };
const amLow: RawStep = { degreeLabel: "vi", notes: [45, 64, 69, 72], rootPc: 9, suffix: "m", requiredPcs: [9, 0, 4], motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "共通音を保ったまま、上声を動かします" };
const fLow: RawStep = { degreeLabel: "IV", notes: [53, 69, 72, 77], rootPc: 5, suffix: "", requiredPcs: [5, 9, 0], hint: "バス上行に対して上声は下行します" };
const gMid: RawStep = { degreeLabel: "V", notes: [55, 67, 71, 74], rootPc: 7, suffix: "", requiredPcs: [7, 11, 2], motion: { kind: "contrary", fromMidi: 77, toMidi: 74 }, hint: "バスは順次上行し、上声はすべて下行します" };
const amHigh: RawStep = { degreeLabel: "vi", notes: [57, 64, 69, 72], rootPc: 9, suffix: "m", requiredPcs: [9, 0, 4], hint: "バスはさらに上行し、上声は下行します" };

const nine: readonly RawStep[] = [
  I_MAJOR,
  { degreeLabel: "iii", notes: [52, 67, 71, 76], rootPc: 4, suffix: "m", requiredPcs: [4, 7, 11], hint: "共通音を保ちます" },
  IV_MAJOR,
  I_MAJOR,
  { degreeLabel: "vi", notes: [45, 69, 72, 76], rootPc: 9, suffix: "m", requiredPcs: [9, 0, 4], hint: "共通音を保ちます" },
  { degreeLabel: "ii", notes: [50, 69, 74, 77], rootPc: 2, suffix: "m", requiredPcs: [2, 5, 9], hint: "共通音を残して次の和音へ" },
  V_MAJOR,
  { degreeLabel: "V7", notes: [43, 67, 71, 77], rootPc: 7, suffix: "7", requiredPcs: [7, 11, 5], forbiddenPcs: omittedFifth(7), requiresFreshStrike: true, motion: { kind: "resolve", fromMidi: 77, toMidi: 76 }, hint: "同じベースのまま V7 を新しく弾きます" },
  { ...I_MAJOR, motion: { kind: "resolve", fromMidi: 77, toMidi: 76 } },
];

const unit3Drills: RawDrill[] = [
  {
    meta: { unitId: "voice-leading-principles", drillId: "common-tone", title: "1. 共通音キープ（iii – vi – iii）", summary: "{n:64} を動かさずに {c:4:m} と {c:9:m} を行き来します", tonality: "major", defaultKeys: [0, 7, 5], principle: "共通音を同じ高さに残す" },
    baseKey: 0,
    steps: [em, amLow, em],
    examples: [
      { id: "A", title: "共通音を残す（iii – vi – iii）", steps: [em, amLow, em] },
      { id: "B", title: "すべて跳躍する（iii – vi – iii）", steps: [
        { ...em, notes: [52, 64, 67, 71] },
        { ...amLow, notes: [57, 64, 69, 72] },
        { ...em, notes: [52, 64, 67, 71] },
      ] },
    ],
  },
  {
    meta: { unitId: "voice-leading-principles", drillId: "contrary-motion", title: "2. バス上行への反進行（IV – V – vi）", summary: "バス {n:53} → {n:55} → {n:57} の上行に対し、上声3声は下行します", tonality: "major", defaultKeys: [0, 7, 5], principle: "バスと上声の反行" },
    baseKey: 0,
    steps: [fLow, gMid, amHigh],
    examples: [
      { id: "A", title: "反行（IV – V – vi）", steps: [fLow, gMid, amHigh] },
      { id: "B", title: "平行（IV – V – vi）", steps: [fLow, { ...gMid, notes: [55, 71, 74, 79] }, { ...amHigh, notes: [57, 72, 76, 81] }] },
    ],
  },
  {
    meta: { unitId: "voice-leading-principles", drillId: "nine-chord-flow", title: "3. 総合 9 コード進行（I–iii–IV–I–vi–ii–V–V7–I）", summary: "共通音・反行・第7音の解決を一続きでつなぎます", tonality: "major", defaultKeys: [0, 7, 5], principle: "共通音・反行・7th 解決の総合" },
    baseKey: 0,
    steps: nine,
    examples: [
      // A really jumps: every chord retakes its root-position shape (C3|C4-E4-G4 → E3|E4-G4-B4 → F3|F4-A4-C5).
      { id: "A", title: "基本形のジャンプ進行", steps: [
        { ...I_MAJOR, notes: [48, 60, 64, 67] },
        { ...em, notes: [52, 64, 67, 71] },
        { ...IV_MAJOR, notes: [53, 65, 69, 72] },
        { ...I_MAJOR, notes: [48, 60, 64, 67] },
      ] },
      { id: "B", title: "共通音を保つ滑らかな進行", steps: [I_MAJOR, em, IV_MAJOR, I_MAJOR] },
    ],
  },
];

const am = (): RawStep => ({ degreeLabel: "i", notes: [45, 64, 69, 72], rootPc: 9, suffix: "m", requiredPcs: [9, 0, 4], hint: "主音を土台に、共通音を保ちます" });
const dm = (): RawStep => ({ degreeLabel: "iv", notes: [50, 65, 69, 74], rootPc: 2, suffix: "m", requiredPcs: [2, 5, 9], hint: "共通音を残して次の和音へ" });
const emLow = (): RawStep => ({ degreeLabel: "v", notes: [52, 64, 67, 71], rootPc: 4, suffix: "m", requiredPcs: [4, 7, 11], hint: "導音なしの自然な v です" });
const e7 = (): RawStep => ({ degreeLabel: "V7", notes: [52, 64, 68, 74], rootPc: 4, suffix: "7", requiredPcs: [4, 8, 2], forbiddenPcs: [11], motion: { kind: "resolve", fromMidi: 74, toMidi: 72 }, hint: "導音を主音へ、第7音を3度へ解決します" });
const dMajor = (): RawStep => ({ degreeLabel: "IV", notes: [50, 66, 69, 74], rootPc: 2, suffix: "", requiredPcs: [2, 6, 9], hint: "上行する旋律的短音階の ♯6 を含みます" });
const eMajor = (): RawStep => ({ degreeLabel: "V", notes: [52, 64, 68, 71], rootPc: 4, suffix: "", requiredPcs: [4, 8, 11], motion: { kind: "common", fromMidi: 64, toMidi: 64 }, hint: "導音を含む V です" });
const gMajor = (): RawStep => ({ degreeLabel: "♭VII", notes: [43, 62, 67, 71], rootPc: 7, suffix: "", requiredPcs: [7, 11, 2], hint: "自然短音階から借りた ♭VII です" });
const fMajor = (): RawStep => ({ degreeLabel: "♭VI", notes: [53, 60, 65, 69], rootPc: 5, suffix: "", requiredPcs: [5, 9, 0], motion: { kind: "contrary", fromMidi: 67, toMidi: 65 }, hint: "自然短音階から借りた ♭VI です" });

const unit4Drills: RawDrill[] = [
  {
    meta: { unitId: "minor-scales-in-practice", drillId: "natural-minor", title: "1. 自然的短音階（i – iv – v – i）", summary: "導音を上げない、自然な短音階の終止", tonality: "minor", defaultKeys: [0, 9, 2], principle: "自然短音階の v – i" },
    baseKey: 9, steps: [am(), dm(), emLow(), am()],
    examples: [{ id: "A", title: "自然的短音階（v → i）", steps: [emLow(), am()] }],
  },
  {
    meta: { unitId: "minor-scales-in-practice", drillId: "harmonic-minor", title: "2. 和声的短音階（i – iv – V7 – i）", summary: "導音を上げた V7 で解決する和声的短音階", tonality: "minor", defaultKeys: [0, 9, 2], principle: "導音 #7 と V7 の解決" },
    baseKey: 9, steps: [am(), dm(), e7(), am()],
    examples: [{ id: "B", title: "和声的短音階（V7 → i）", steps: [e7(), am()] }],
  },
  {
    meta: { unitId: "minor-scales-in-practice", drillId: "melodic-minor", title: "3. 旋律的短音階（i – IV – V – i）", summary: "上行で ♯6・♯7 を使う旋律的短音階", tonality: "minor", defaultKeys: [0, 9, 2], principle: "上行の #6・#7" },
    baseKey: 9, steps: [am(), dMajor(), eMajor(), am()],
    examples: [{ id: "C", title: "旋律的短音階（IV – V → i）", steps: [dMajor(), eMajor(), am()] }],
  },
  {
    meta: { unitId: "minor-scales-in-practice", drillId: "mixed-minor-line", title: "4. 実戦混用（i – ♭VII – ♭VI – V7 – i）", summary: "自然短音階の ♭VII・♭VI から導音つき V7 へ", tonality: "minor", defaultKeys: [0, 9, 2], principle: "自然・和声の混用" },
    baseKey: 9, steps: [am(), gMajor(), fMajor(), e7(), am()],
    examples: [
      { id: "A", title: "自然的 → 和声的短音階の混用", steps: [gMajor(), fMajor(), e7(), am()] },
    ],
  },
];

const unit1Drills: RawDrill[] = [
  {
    meta: { unitId: "triad-foundation", drillId: "i-iv-i", title: "1. I – IV – I の連結", summary: "共通音 {n:72} を保ち、{p:65} の和音へ", tonality: "major", defaultKeys: [0, 7, 5], principle: "共通音の保持" },
    baseKey: 0, steps: [I_MAJOR, withMotion(IV_MAJOR, { kind: "common", fromMidi: 72, toMidi: 72 }), I_MAJOR],
    examples: [
      { id: "A", title: "ペダルベース（I – IV/I – I）", steps: [I_MAJOR, IV_C, I_MAJOR] },
      { id: "B", title: "バス移動（I – IV – I）", steps: [I_MAJOR, IV_MAJOR, I_MAJOR] },
    ],
  },
  {
    meta: { unitId: "triad-foundation", drillId: "i-v-i", title: "2. I – V – I の連結", summary: "共通音 {n:67} を保ち、上声を下行させます", tonality: "major", defaultKeys: [0, 7, 5], principle: "共通音と上声の下行" },
    baseKey: 0, steps: [I_MAJOR, withMotion(V_MAJOR, { kind: "common", fromMidi: 67, toMidi: 67 }), I_MAJOR],
    examples: [
      { id: "A", title: "ペダルベース（I – V/I – I）", steps: [I_MAJOR, V_C, I_MAJOR] },
      { id: "B", title: "バス移動（I – V – I）", steps: [I_MAJOR, V_MAJOR, I_MAJOR] },
    ],
  },
  {
    meta: { unitId: "triad-foundation", drillId: "i-iv-v-i", title: "3. I – IV – V – I（反行）", summary: "IV → V でバスが上行し、上声は反行します", tonality: "major", defaultKeys: [0, 7, 5], principle: "バスと上声の反行" },
    baseKey: 0, steps: [I_MAJOR, withMotion(IV_MAJOR, { kind: "common", fromMidi: 72, toMidi: 72 }), withMotion(V_CONTRARY, { kind: "resolve", fromMidi: 71, toMidi: 72 }), I_MAJOR],
    examples: [
      { id: "A", title: "ペダルベース版（I – IV/I – V/I – I）", steps: [I_MAJOR, IV_C, V_C, I_MAJOR] },
      { id: "B", title: "バス移動版（I – IV – V – I）", steps: [I_MAJOR, IV_MAJOR, V_CONTRARY, I_MAJOR] },
    ],
  },
];

const UNITS: readonly RawUnit[] = [
  { meta: { unitId: "triad-foundation", trackId: "T1", title: "主要三和音と4声の基本配置", summary: "I・IV・V を、左手1音＋右手3音の4声でつなぎます", abSummary: "ペダルベース vs バス移動" }, drills: unit1Drills },
  { meta: { unitId: "dominant-seventh", trackId: "T1", title: "ドミナントセブンスの解決", summary: "V7 の第5音を省き、第7音の下行を聴きます", abSummary: "V→I vs V7→I" }, drills: unit2Drills },
  { meta: { unitId: "voice-leading-principles", trackId: "T1", title: "ボイスリーディング 3 原則", summary: "共通音・反行・7th の解決を一続きで練習します", abSummary: "ジャンプ vs 滑らかな連結" }, drills: unit3Drills },
  { meta: { unitId: "minor-scales-in-practice", trackId: "T1", title: "3 種のマイナーと実戦混用", summary: "自然・和声・旋律的短音階を同じ曲線で比べます", abSummary: "自然的 vs 和声的・旋律的" }, drills: unit4Drills },
];

const curriculum = createTrackCurriculum(UNITS);

/** The drill at one key (defaults to the drill's first recommended key). */
export type Track1DrillSpec = DrillSpec;

export function getTrack1Units(): readonly HarmonyUnitMeta[] {
  return curriculum.getUnits();
}

export function getTrack1Drill(unitId: string, drillId: string): HarmonyDrillMeta | undefined {
  return curriculum.getDrillMeta(unitId, drillId);
}

export function allTrack1Drills(): readonly HarmonyDrillMeta[] {
  return curriculum.allDrills();
}

export function getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  return curriculum.getDrillSpec(unitId, drillId, key);
}
