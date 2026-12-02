import { describe, expect, it } from "vitest";
import reference from "./builtins.p12-4.reference.json";
import expectedNotes from "./builtins.p12-4.expected.json";
import { BUILTINS, BUILTIN_GROUPS, DEFS, buildBuiltin, builtinDisplayName } from "./builtins";
import { JAZZ_DEFS } from "./builtins.p12-4";
import { judgeChord } from "./judging";
import { planToday } from "./planner";
import { CURRICULUM, QUALITIES, EXTRA_QUALITIES, pc } from "./recipes";
import { emptyStore, storeSchema } from "./store";

/**
 * P12.4-02: the jazz and composing progressions. The reference (`builtins.p12-4.reference.json`) is the original
 * proposal: each bar, and the chords it should make in C. It is verification only; nothing in the app shows it.
 * P28-02 appended four more at the end; the reference and the pinned answers still cover the first eighteen.
 */
type Reference = Record<string, { bars: string[][]; exampleInC: string[][]; mode: "major" | "minor" }>;
const REFERENCE = reference as Reference;
/** The eighteen imported in P12.4-02 (the reference and the pinned answers below cover these only). */
const ORIGINAL_JAZZ_18 = JAZZ_DEFS.slice(0, 18).map((def) => def.id);
/** The four added in P28-02, after the eighteen. */
const P28_NEW_4 = ["jp-ouudou-pedal", "jp-456", "mn-fourth-cycle", "jz-deceptive-return"];
/** Kana, kanji, letters, digits and the few marks a chord word needs. */
const TITLE_CHARS = new RegExp("^[\u3000-\u30ff\u4e00-\u9fff\u30fc\u30fbA-Za-z0-9 +#()\u266d\u266f\uff08\uff09-]+$");
const ORIGINAL_25 = ["ii-v-i-major", "ii-v-i-minor", "i-vi7-ii-v", "i-v-vi-iv", "iv-iii-ii-i", "iv-iii7-vi", "backdoor", "imaj9-ivmaj9", "ouudou", "komuro", "marusa", "canon", "sdm", "circle", "iii-vi-ii-v-i", "tritone", "passing-dim", "sus4", "ii-v-i-ext", "bvi-bvii-i", "dorian", "lofi-minor", "aeolian", "minor-cadence", "andalusian"];

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const notePc = (name: string) => (NOTE_PC[name[0]!]! + (name[1] === "b" ? -1 : name[1] === "#" ? 1 : 0) + 12) % 12;
const QUALITY_OF: Record<string, { quality: string; tensions: string[] }> = {
  "": { quality: "maj", tensions: [] }, m: { quality: "min", tensions: [] }, maj7: { quality: "maj7", tensions: [] }, m7: { quality: "min7", tensions: [] },
  "7": { quality: "dom7", tensions: [] }, m7b5: { quality: "min7b5", tensions: [] }, "7alt": { quality: "dom7", tensions: ["b9"] }, "m(maj7)": { quality: "minMaj7", tensions: [] },
  "+": { quality: "aug", tensions: [] }, "6": { quality: "six", tensions: [] }, m6: { quality: "min6", tensions: [] }, dim7: { quality: "dim7", tensions: [] },
  "7sus": { quality: "dom7sus4", tensions: [] }, maj9: { quality: "maj9", tensions: [] },
};
function expectedChord(token: string) {
  const match = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(token)!;
  const kind = QUALITY_OF[match[2]!]!;
  return { root: notePc(match[1]!), quality: kind.quality, tensions: kind.tensions, bass: match[3] ? notePc(match[3]) : undefined };
}

describe("P12.4-02 the new progressions are what the proposal says", () => {
  it("has the 18 imported progressions and no others (one proposal item was the same as an existing one)", () => {
    expect(ORIGINAL_JAZZ_18).toHaveLength(18);
    expect(new Set(ORIGINAL_JAZZ_18)).toEqual(new Set(Object.keys(REFERENCE)));
    expect(ORIGINAL_JAZZ_18).not.toContain("jd-minor-four");
  });

  it("each is 1, 2, 4, 8 or 12 bars and at most 48 chords", () => {
    for (const id of ORIGINAL_JAZZ_18) {
      const bars = REFERENCE[id]!.bars.length;
      expect([1, 2, 4, 8, 12], id).toContain(bars);
      const built = buildBuiltin(id, 0);
      expect(built.chords.length, id).toBeLessThanOrEqual(48);
      expect(built.chords.reduce((n, c) => n + c.beats, 0), `${id} beats`).toBe(bars * 4);
    }
  });

  it("makes the chords of the proposal in C (the chord, its tension and its bass), in the proposal's order and length", () => {
    for (const id of ORIGINAL_JAZZ_18) {
      const wanted = REFERENCE[id]!.exampleInC.flat().map(expectedChord);
      const built = buildBuiltin(id, 0).chords;
      expect(built.length, id).toBe(wanted.length);
      built.forEach((c, i) => {
        const w = wanted[i]!;
        expect(c.chord.root, `${id} #${i} root`).toBe(w.root);
        expect(c.chord.quality, `${id} #${i} quality`).toBe(w.quality);
        expect([...c.chord.tensions], `${id} #${i} tensions`).toEqual(w.tensions);
        expect(c.chord.bass === undefined ? undefined : pc(c.chord.bass), `${id} #${i} bass`).toBe(w.bass === w.root ? undefined : w.bass);
      });
      const beatsPerBar = REFERENCE[id]!.bars.flatMap((bar) => bar.map(() => 4 / bar.length));
      expect(built.map((c) => c.beats), `${id} beats`).toEqual(beatsPerBar);
    }
  });

  it("sounds in all twelve keys: no chord is silent, and the keyboard answer shown is accepted", () => {
    for (const id of ORIGINAL_JAZZ_18) {
      for (let key = 0; key < 12; key += 1) {
        const built = buildBuiltin(id, key);
        for (const c of built.chords) {
          expect(c.notes.length, `${id} k${key} ${c.chord.label}`).toBeGreaterThanOrEqual(3);
          expect(c.notes.every((n) => n >= 0 && n <= 127)).toBe(true);
          expect(judgeChord({ notes: c.notes, chord: c.chord, judge: built.judge }, c.notes).ok, `${id} k${key} ${c.chord.label}`).toBe(true);
        }
      }
    }
  });
});

describe("P28-02 the four added progressions", () => {
  it("are the four written ones, after the eighteen, with the titles the review fixed", () => {
    expect(JAZZ_DEFS).toHaveLength(22);
    expect(JAZZ_DEFS.slice(18).map((def) => def.id)).toEqual(P28_NEW_4);
    const titleOf = (id: string) => builtinDisplayName(JAZZ_DEFS.find((def) => def.id === id)!);
    expect(titleOf("jp-ouudou-pedal")).toBe("王道進行（前半ベース固定）");
    expect(titleOf("jp-456")).toBe("4-5-6-1");
    expect(titleOf("mn-fourth-cycle")).toBe("マイナー4度循環・8小節");
    expect(titleOf("jz-deceptive-return")).toBe("偽終止からの帰還");
  });

  it("sounds in all twelve keys: every chord has three or more notes, stays in 0…127, and the keyboard answer is accepted", () => {
    for (const id of P28_NEW_4) {
      for (let key = 0; key < 12; key += 1) {
        const built = buildBuiltin(id, key);
        expect(built.chords.length, `${id} k${key}`).toBeGreaterThanOrEqual(2);
        for (const c of built.chords) {
          expect(c.notes.length, `${id} k${key} ${c.chord.label}`).toBeGreaterThanOrEqual(3);
          expect(c.notes.every((n) => n >= 0 && n <= 127)).toBe(true);
          expect(judgeChord({ notes: c.notes, chord: c.chord, judge: built.judge }, c.notes).ok, `${id} k${key} ${c.chord.label}`).toBe(true);
        }
      }
    }
  });

  it("keeps the written /IV bass of jp-ouudou-pedal: the second chord is V over IV in every key, and the bass is required", () => {
    for (let key = 0; key < 12; key += 1) {
      const built = buildBuiltin("jp-ouudou-pedal", key);
      const second = built.chords[1]!;
      expect(second.chord.bass, `key ${key}`).toBeDefined();
      expect(pc(second.chord.bass!), `key ${key}`).toBe(pc(key + 5));
      expect(pc(second.chord.root), `key ${key}`).toBe(pc(key + 7));
      expect(pc(second.notes[0]!), `key ${key}`).toBe(pc(key + 5));
      const withoutBass = second.notes.slice(1);
      expect(judgeChord({ notes: second.notes, chord: second.chord, judge: "core" }, withoutBass).ok, `key ${key}`).toBe(false);
    }
  });
});

describe("P12.4-02 the answers are pinned (the E2E reads the same file)", () => {
  it("every chord name, note and length of the 18 progressions in 12 keys is what was written down", () => {
    const expected = expectedNotes as Record<string, { key: number; label: string[]; notes: number[][]; beats: number[] }[]>;
    expect(Object.keys(expected).sort()).toEqual([...ORIGINAL_JAZZ_18].sort());
    for (const id of ORIGINAL_JAZZ_18) {
      expect(expected[id]).toHaveLength(12);
      for (const entry of expected[id]!) {
        const built = buildBuiltin(id, entry.key).chords;
        expect(built.map((c) => c.chord.label), `${id} k${entry.key}`).toEqual(entry.label);
        expect(built.map((c) => c.notes), `${id} k${entry.key}`).toEqual(entry.notes);
        expect(built.map((c) => c.beats), `${id} k${entry.key}`).toEqual(entry.beats);
      }
    }
  });
});

describe("P12.4-02 what was there stays", () => {
  it("the 25 ids and their order are unchanged, and the new ones come after", () => {
    expect(BUILTINS.slice(0, 25).map((b) => b.id)).toEqual(DEFS.slice(0, 25).map((d) => d.id));
    expect([...BUILTINS.slice(0, 25).map((b) => b.id)].sort()).toEqual([...ORIGINAL_25].sort());
    expect(BUILTINS.slice(25).map((b) => b.id)).toEqual([...ORIGINAL_JAZZ_18, ...P28_NEW_4]);
  });

  it("the shape curriculum asks for nothing new: the added chord kinds are not in it", () => {
    expect(QUALITIES).toHaveLength(14);
    for (const extra of EXTRA_QUALITIES) {
      expect((QUALITIES as readonly string[]).includes(extra)).toBe(false);
      expect(CURRICULUM.some((entry) => (entry.quality as string) === extra)).toBe(false);
    }
  });

  it("an existing record still loads with the new progressions present", () => {
    const store = emptyStore(new Date("2026-10-11T00:00:00.000Z"));
    store.progressions["builtin:ii-v-i-major:1"] = { state: "passed", recent: [], keys: { "0": { bestSec: 3, lastSec: 4, lastAt: "2026-10-01T00:00:00.000Z" } } } as never;
    expect(() => storeSchema.parse(JSON.parse(JSON.stringify(store)))).not.toThrow();
  });

  it("only the thirteen progressions outside today's pool are not candidates of today's automatic plan", () => {
    expect(BUILTINS.filter((b) => !b.todayPool).map((b) => b.id)).toEqual([
      "jd-major-third-cycle", "jd-dominant-chain", "jd-constant-structure", "jf-jazz-blues", "jf-minor-blues", "jf-rhythm-a",
      "md-pedal", "md-slash-dominant", "md-lydian-vamp", "md-bossa-descent", "md-modal-halfstep", "cp-chromatic-mediant", "mn-fourth-cycle",
    ]);
    const outside = BUILTINS.filter((b) => !b.todayPool).map((b) => b.id);
    const store = emptyStore(new Date("2026-10-11T00:00:00.000Z"));
    for (const day of [11, 12, 13, 14, 15]) {
      const plan = planToday(store, [], new Date(`2026-10-${day}T09:00:00.000Z`), { forceNew: true });
      for (const task of plan.tasks) for (const id of outside) expect(task.key.includes(id), `${day}: ${id}`).toBe(false);
    }
  });
});

describe("P12.4-02 the chord kinds that were added", () => {
  const first = (id: string, i: number) => buildBuiltin(id, 0).chords[i]!;

  it("+ is C E G♯, 6 is C E G A, m(maj7) is C E♭ G B (the answer plays exactly those pitch classes)", () => {
    const pcs = (id: string, i: number) => new Set(first(id, i).notes.map(pc));
    expect(pcs("jd-major-line-cliche", 1)).toEqual(new Set([0, 4, 8]));
    expect(pcs("jd-major-line-cliche", 2)).toEqual(new Set([0, 4, 7, 9]));
    expect(pcs("jd-minor-line-cliche", 1)).toEqual(new Set([0, 3, 7, 11]));
  });

  it("7alt is written 7(♭9): the ♭9 is in the answer and in the name", () => {
    const g7 = first("jb-minor-251", 1);
    expect(g7.chord.label).toBe("G7(♭9)");
    expect(g7.notes.map(pc)).toContain(8);
  });

  it("a slash chord needs its bass: Cmaj7/B is right with B at the bottom and wrong with C at the bottom", () => {
    const slash = first("jd-descending-bass", 1);
    expect(slash.chord.label).toBe("Cmaj7/B");
    expect(judgeChord({ notes: slash.notes, chord: slash.chord, judge: "core" }, slash.notes).ok).toBe(true);
    const wrongBass = [slash.notes[0]! + 1, ...slash.notes.slice(1)]; // C at the bottom instead of B
    expect(judgeChord({ notes: slash.notes, chord: slash.chord, judge: "core" }, wrongBass).ok).toBe(false);
  });

  it("a bass that is not in the chord is part of the answer, not an extra note (D over C)", () => {
    const lydian = first("md-lydian-vamp", 1);
    expect(lydian.chord.label).toBe("D/C");
    expect(judgeChord({ notes: lydian.notes, chord: lydian.chord, judge: "core" }, lydian.notes).ok).toBe(true);
    // the bass is required: the plain triad without C is wrong
    const withoutBass = lydian.notes.slice(1);
    expect(judgeChord({ notes: lydian.notes, chord: lydian.chord, judge: "core" }, withoutBass).ok).toBe(false);
  });
});

describe("P12.4-02 the list", () => {
  it("puts all 47 progressions in exactly one of the six groups, the 22 in the groups the instruction says", () => {
    expect(BUILTIN_GROUPS.map((g) => g.ids.length)).toEqual([6, 8, 6, 14, 3, 10]);
    expect(BUILTIN_GROUPS.map((g) => g.name)).toEqual(["基本", "J-POP", "マイナー", "ジャズ基礎・仕掛け", "ジャズ・フォーム", "ネオソウル・モーダル"]);
    const all = BUILTIN_GROUPS.flatMap((g) => g.ids);
    expect(all).toHaveLength(47);
    expect(new Set(all).size).toBe(47);
    expect(new Set(all)).toEqual(new Set(BUILTINS.map((b) => b.id)));
    const groupOf = (id: string) => BUILTIN_GROUPS.find((g) => g.ids.includes(id))!.group;
    const inGroup: Record<string, string[]> = {
      jpop: ["jp-ouudou-pedal", "jp-456"],
      minor: ["jb-minor-251", "mn-fourth-cycle"],
      jazz: ["jb-tritone-turnaround", "jb-3625", "jd-minor-line-cliche", "jd-major-line-cliche", "jd-descending-bass", "jd-major-third-cycle", "jd-dominant-chain", "jd-constant-structure", "md-bossa-descent", "jz-deceptive-return"],
      "jazz-form": ["jf-jazz-blues", "jf-minor-blues", "jf-rhythm-a"],
      neosoul: ["md-pedal", "md-slash-dominant", "md-lydian-vamp", "md-modal-halfstep", "cp-chromatic-mediant"],
    };
    for (const [group, ids] of Object.entries(inGroup)) for (const id of ids) expect(groupOf(id), id).toBe(group);
    expect(Object.values(inGroup).flat()).toHaveLength(22);
    for (const b of BUILTINS) expect(groupOf(b.id), b.id).toBe(b.group);
  });

  it("the jazz forms are practised in six keys, everything else in twelve", () => {
    const sixKeys = BUILTINS.filter((b) => b.practiceKeys === "jazz6").map((b) => b.id).sort();
    expect(sixKeys).toEqual(["jf-jazz-blues", "jf-minor-blues", "jf-rhythm-a"]);
  });

  it("names are plain harmonic words: a short title and a one-line use, no marks of a song or an artist", () => {
    for (const def of JAZZ_DEFS) {
      const title = builtinDisplayName({ title: def.title, name: def.name });
      expect(title.length, def.id).toBeLessThanOrEqual(24);
      expect(title, def.id).toMatch(TITLE_CHARS);
      expect((def.usage ?? "").length, def.id).toBeGreaterThan(0);
      expect((def.usage ?? "").length, def.id).toBeLessThanOrEqual(60);
      expect(def.id, def.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("says 7(♭9) in the use line of every progression that has b9, and the old 代用 note is gone", () => {
    const withB9 = JAZZ_DEFS.filter((def) => def.tensions?.some((t) => t?.includes("b9")));
    expect(withB9.length).toBeGreaterThan(0);
    for (const def of withB9) expect(def.usage, def.id).toContain("7(♭9)");
    for (const def of JAZZ_DEFS) expect(def.usage ?? "", def.id).not.toContain("代用");
  });

  it("gives all 47 a point to hear, and the 22 (the eighteen and the four of P28-02) explain themselves in all twelve keys", () => {
    expect(BUILTINS).toHaveLength(47);
    expect(BUILTINS.filter((b) => b.pointText.length > 0)).toHaveLength(47);
    const checked = [...ORIGINAL_JAZZ_18, ...P28_NEW_4];
    expect(checked).toHaveLength(22);
    for (const id of checked) {
      for (let key = 0; key < 12; key += 1) {
        expect(buildBuiltin(id, key).pointIsTheory, `${id} k${key}`).toBe(false);
      }
    }
  });
});
