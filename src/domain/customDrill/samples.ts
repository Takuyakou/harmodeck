import type { CompingPackV1, DrillPackV1, SequencePackV1 } from "./types";

export interface SamplePack { readonly id: string; readonly pack: DrillPackV1 }

const ANTICIPATION: CompingPackV1 = {
  schemaVersion: 1,
  kind: "comping",
  title: "見本：4拍目裏の先取り",
  goal: "4拍目裏で次のコードを先に弾き、次の小節の頭は伸ばしたまま待つ",
  focus: "左手は1拍目と3拍目で動かない。右手の先取りは短く軽く",
  tags: ["pop", "anticipation"],
  key: "C",
  timeSignature: "4/4",
  bpm: 96,
  slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 | Dm7 | G7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["~.X.|X..P"], lh: ["B...|B..."] },
};

const SHUFFLE: CompingPackV1 = {
  schemaVersion: 1,
  kind: "comping",
  title: "見本：シャッフルの裏打ち",
  goal: "3連の3つ目だけを右手で刻み、シャッフルの跳ねを体に入れる",
  focus: "右手は短く切る。3連の真ん中は弾かずに心の中で数える",
  tags: ["blues", "shuffle"],
  key: "G",
  timeSignature: "4/4",
  bpm: 104,
  slotsPerBeat: 3,
  chart: "| G7 | C7 | G7 | D7 C7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["..X|..X|..X|..X"], lh: ["B..|...|B..|..."] },
};

/** The sequence sample (CD-4). */
export const SEQUENCE_SAMPLE: SequencePackV1 = {
  schemaVersion: 1,
  kind: "sequence",
  title: "見本：メジャースケールの3度",
  goal: "スケールを3度ずつ上がり下がりする運指を、止まらずに弾く",
  focus: "1拍に2音。指くぐりは小節の頭の前で準備する",
  tags: ["scale", "thirds"],
  key: "C",
  timeSignature: "4/4",
  bpm: 88,
  slotsPerBeat: 2,
  chart: "| Cmaj7 | Fmaj7 | G7 | Cmaj7 |",
  hand: "rh",
  lines: [
    "C4 E4 D4 F4 E4 G4 F4 A4",
    "G4 B4 A4 C5 B4 D5 C5 E5",
    "D5 B4 C5 A4 B4 G4 A4 F4",
    "G4 E4 F4 D4 C4 ~ ~ .",
  ],
};

/** The built-in samples, seeded once per file (requirements §2.1). Ids never change. */
export const SAMPLE_PACKS: readonly SamplePack[] = [
  { id: "sample-anticipation", pack: ANTICIPATION },
  { id: "sample-shuffle", pack: SHUFFLE },
  { id: "sample-thirds", pack: SEQUENCE_SAMPLE },
];
