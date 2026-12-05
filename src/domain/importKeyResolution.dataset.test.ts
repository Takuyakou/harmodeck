import { describe, expect, it } from "vitest";
import { DEFS } from "./chordDojo/builtins";
import { symbol, type BuiltinQuality } from "./chordDojo/recipes";
import { inferImportKey } from "./importKeyResolution";
import type { ChordSymbol, Tension } from "./types";

/**
 * V420-REL 1-6: the lead's prototype (`key-proto/keyProto.test.ts`, algoD) measured over 77 progressions ×
 * 12 keys. The table below is `keyproto-result.txt`'s `D=` column: the answer has to be the prototype's,
 * progression by progression, and the tally has to stay 54 exact / 7 accepted / 2 relative / 13 unknown / 1 wrong.
 */
type Mode = "major" | "minor";
interface Item { id: string; mode: Mode; chords: { root: number; q: BuiltinQuality; beats: number; t?: Tension[]; bass?: number }[]; accept?: string[] }
interface Key { tonic: number; mode: Mode }

const pc = (value: number) => ((value % 12) + 12) % 12;
const kid = (key: Key) => `${key.tonic}${key.mode === "major" ? "M" : "m"}`;
const relative = (key: Key): Key => key.mode === "major" ? { tonic: pc(key.tonic + 9), mode: "minor" } : { tonic: pc(key.tonic + 3), mode: "major" };

/** The prototype's 47 built-in progressions. */
const items: Item[] = DEFS.map((definition) => ({
  id: definition.id,
  mode: definition.mode,
  chords: definition.roots.map((root, index) => ({
    root,
    q: definition.qualities[index]!,
    beats: definition.beats?.[index] ?? 4,
    ...(definition.tensions?.[index] ? { t: definition.tensions[index]! } : {}),
    ...(definition.basses?.[index] === undefined ? {} : { bass: definition.basses[index]! }),
  })),
}));

const extra = (id: string, mode: Mode, text: string, accept?: string[]): Item => ({
  id, mode, ...(accept ? { accept } : {}),
  chords: text.trim().split(/\s+/).map((token) => {
    const [root, quality, beats] = token.split(":");
    return { root: Number(root), q: quality as BuiltinQuality, beats: beats ? Number(beats) : 4 };
  }),
});

const REL_MAJOR = ["9m"];
const REL_MINOR = ["3M"];
/** The prototype's 30 added progressions (they bring the set to 77). */
const added: Item[] = [
  extra("pop-1645", "major", "0:maj 9:min 5:maj 7:maj"),
  extra("pop-1564", "major", "0:maj 7:maj 9:min 5:maj"),
  extra("blues-12", "major", "0:dom7 5:dom7 0:dom7 0:dom7 5:dom7 5:dom7 0:dom7 0:dom7 7:dom7 5:dom7 0:dom7 7:dom7"),
  extra("I-III7-vi-IV", "major", "0:maj 4:dom7 9:min 5:maj"),
  extra("I-bVII-IV-I", "major", "0:maj 10:maj 5:maj 0:maj"),
  extra("I-iv", "major", "0:maj 5:min 0:maj 5:min"),
  extra("ii-V-loop", "major", "2:min7 7:dom7", ["?", "2m"]),
  extra("vi-IV-I-V", "major", "9:min 5:maj 0:maj 7:maj", REL_MAJOR),
  extra("IV-V-vi", "major", "5:maj 7:maj 9:min", REL_MAJOR),
  extra("I-IV-vamp", "major", "0:maj7 5:maj7", ["?"]),
  extra("I-V-vi-iii-IV-I-ii-V", "major", "0:maj 7:maj 9:min 4:min 5:maj 0:maj 2:min 7:maj"),
  extra("ladybird-turn", "major", "0:maj7 3:maj7 8:maj7 1:maj7", ["?"]),
  extra("I-vi-ii-V-triads", "major", "0:maj 9:min 2:min 7:maj"),
  extra("IV-I-V-vi", "major", "5:maj 0:maj 7:maj 9:min", REL_MAJOR),
  extra("I-V/vi-vi-V/V-V", "major", "0:maj7 4:dom7 9:min7 2:dom7 7:dom7 0:maj7"),
  extra("rhythm-A", "major", "0:maj7:2 9:min7:2 2:min7:2 7:dom7:2 4:min7:2 9:dom7:2 2:min7:2 7:dom7:2"),
  extra("i-VI-III-VII", "minor", "0:min 8:maj 3:maj 10:maj", REL_MINOR),
  extra("i-iv-V7-i", "minor", "0:min 5:min 7:dom7 0:min"),
  extra("andalusian", "minor", "0:min 10:maj 8:maj 7:dom7"),
  extra("dorian-vamp", "minor", "0:min7 5:dom7", ["?"]),
  extra("i-v-iv-i", "minor", "0:min 7:min 5:min 0:min"),
  extra("i-VI-iv-V", "minor", "0:min 8:maj 5:min 7:maj"),
  extra("i-iv-iio-V", "minor", "0:min7 5:min7 2:min7b5 7:dom7"),
  extra("VI-VII-i", "minor", "8:maj 10:maj 0:min", REL_MINOR),
  extra("i-VII-VI-VII", "minor", "0:min 10:maj 8:maj 10:maj", REL_MINOR),
  extra("minor-blues", "minor", "0:min7 0:min7 0:min7 0:min7 5:min7 5:min7 0:min7 0:min7 8:dom7 7:dom7 0:min7 7:dom7"),
  extra("autumn", "minor", "5:min7 10:dom7 3:maj7 8:maj7 2:min7b5 7:dom7 0:min7 0:min7", REL_MINOR),
  extra("i-VI-VII-i", "minor", "0:min 8:maj 10:maj 0:min"),
  extra("i-iv-VII-III", "minor", "0:min7 5:min7 10:dom7 3:maj7", REL_MINOR),
  extra("im-V7-loop", "minor", "0:min 7:dom7"),
];
items.push(...added);

const build = (item: Item, key: number): { chords: ChordSymbol[]; beats: number[] } => ({
  chords: item.chords.map((chord) => symbol(pc(key + chord.root), chord.q, chord.t ?? [], chord.bass === undefined ? undefined : pc(key + chord.bass))),
  beats: item.chords.map((chord) => chord.beats),
});

type Outcome = "exact" | "accepted" | "relative" | "unknown" | "wrong";
const KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;
/** The candidates may be spelled either way; only the pitch class matters (the prototype compared those). */
const ENHARMONIC: Readonly<Record<string, string>> = {
  "C#": "Db", "D#": "Eb", "Gb": "F#", "G#": "Ab", "A#": "Bb", "Cb": "B", "B#": "C", "E#": "F", "Fb": "E",
};
const keyOfLabel = (label: string | undefined): Key | undefined => {
  if (!label) return undefined;
  const normalized = label.replace(/♯/g, "#").replace(/♭/g, "b");
  const match = /^([A-G][#b]?) (major|minor)$/.exec(normalized);
  if (!match) throw new Error(`the decision's key does not read: ${label}`);
  const spelled = ENHARMONIC[match[1]!] ?? match[1]!;
  const tonic = KEY_NAMES.indexOf(spelled as typeof KEY_NAMES[number]);
  if (tonic < 0) throw new Error(`the decision's key does not read: ${label}`);
  return { tonic, mode: match[2] as Mode };
};

function judge(item: Item, key: number, label: string | undefined): Outcome {
  const truth: Key = { tonic: pc(key), mode: item.mode };
  const got = keyOfLabel(label);
  if (!got) return item.accept?.includes("?") ? "accepted" : "unknown";
  if (kid(got) === kid(truth)) return "exact";
  if (item.accept?.includes(kid({ tonic: pc(got.tonic - key), mode: got.mode }))) return "accepted";
  if (kid(got) === kid(relative(truth))) return "relative";
  return "wrong";
}

/** `keyproto-result.txt`'s `D=` column, in the prototype's item order. */
const EXPECTED: readonly (readonly [string, Outcome])[] = [
  ["ii-v-i-major", "exact"], ["ii-v-i-minor", "exact"], ["i-vi7-ii-v", "exact"], ["i-v-vi-iv", "exact"],
  ["iv-iii-ii-i", "exact"], ["iv-iii7-vi", "relative"], ["backdoor", "exact"], ["imaj9-ivmaj9", "unknown"],
  ["ouudou", "exact"], ["komuro", "relative"], ["marusa", "wrong"], ["canon", "exact"],
  ["sdm", "exact"], ["circle", "exact"], ["iii-vi-ii-v-i", "exact"], ["tritone", "exact"],
  ["passing-dim", "exact"], ["sus4", "exact"], ["ii-v-i-ext", "exact"], ["bvi-bvii-i", "exact"],
  ["dorian", "unknown"], ["lofi-minor", "exact"], ["aeolian", "exact"], ["minor-cadence", "exact"],
  ["andalusian", "exact"], ["jb-minor-251", "exact"], ["jb-tritone-turnaround", "exact"], ["jb-3625", "unknown"],
  ["jd-minor-line-cliche", "exact"], ["jd-major-line-cliche", "exact"], ["jd-descending-bass", "unknown"], ["jd-major-third-cycle", "unknown"],
  ["jd-dominant-chain", "unknown"], ["jd-constant-structure", "unknown"], ["jf-jazz-blues", "exact"], ["jf-minor-blues", "exact"],
  ["jf-rhythm-a", "exact"], ["md-pedal", "exact"], ["md-slash-dominant", "unknown"], ["md-lydian-vamp", "unknown"],
  ["md-bossa-descent", "exact"], ["md-modal-halfstep", "unknown"], ["cp-chromatic-mediant", "unknown"], ["jp-ouudou-pedal", "exact"],
  ["jp-456", "exact"], ["mn-fourth-cycle", "exact"], ["jz-deceptive-return", "exact"], ["pop-1645", "exact"],
  ["pop-1564", "exact"], ["blues-12", "exact"], ["I-III7-vi-IV", "exact"], ["I-bVII-IV-I", "exact"],
  ["I-iv", "unknown"], ["ii-V-loop", "accepted"], ["vi-IV-I-V", "accepted"], ["IV-V-vi", "exact"],
  ["I-IV-vamp", "accepted"], ["I-V-vi-iii-IV-I-ii-V", "exact"], ["ladybird-turn", "accepted"], ["I-vi-ii-V-triads", "exact"],
  ["IV-I-V-vi", "exact"], ["I-V/vi-vi-V/V-V", "exact"], ["rhythm-A", "exact"], ["i-VI-III-VII", "exact"],
  ["i-iv-V7-i", "exact"], ["andalusian", "exact"], ["dorian-vamp", "accepted"], ["i-v-iv-i", "exact"],
  ["i-VI-iv-V", "exact"], ["i-iv-iio-V", "exact"], ["VI-VII-i", "accepted"], ["i-VII-VI-VII", "exact"],
  ["minor-blues", "exact"], ["autumn", "accepted"], ["i-VI-VII-i", "exact"], ["i-iv-VII-III", "exact"],
  ["im-V7-loop", "unknown"],
];

describe("V420-REL 1-6: the graded chord fit on the lead's 77 progressions × 12 keys", () => {
  it("has the prototype's set", () => {
    expect(items.map((item) => item.id)).toEqual(EXPECTED.map(([id]) => id));
  });

  it("answers every progression in every key as the prototype did", () => {
    const tally: Record<Outcome, number> = { exact: 0, accepted: 0, relative: 0, unknown: 0, wrong: 0 };
    items.forEach((item, index) => {
      const [id, expected] = EXPECTED[index]!;
      expect(item.id, `item ${index}`).toBe(id);
      for (let key = 0; key < 12; key += 1) {
        const { chords, beats } = build(item, key);
        const decision = inferImportKey(chords, beats);
        const outcome = judge(item, key, decision.key);
        expect(outcome, `${id} in key ${key} (${chords.map((chord) => chord.label).join(" ")})`).toBe(expected);
        tally[outcome] += 1;
      }
    });
    // 77 × 12 = 924, divided the prototype's way: 54 / 7 / 2 / 13 / 1.
    expect({
      exact: tally.exact / 12, accepted: tally.accepted / 12, relative: tally.relative / 12,
      unknown: tally.unknown / 12, wrong: tally.wrong / 12,
    }).toEqual({ exact: 54, accepted: 7, relative: 2, unknown: 13, wrong: 1 });
  });
});
