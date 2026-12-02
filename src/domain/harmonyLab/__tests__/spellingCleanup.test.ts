import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatNoteNameWithOctave } from "../spelling";

/**
 * P27-03-fix-2 F11: the old per-step spelling hints are gone. `rootSpellHint` stays (a chromatic root's accidental is
 * a property of the chord, not of a note), but nothing may name a "spell hint" for a single voice any more.
 */
const ROOTS = ["src/domain/harmonyLab", "src/views/chord-dojo/harmony-lab"];
// Split so this test's own source never contains the retired words contiguously.
const RETIRED = ["spell" + "Hint", "from" + "Spell" + "Hint", "to" + "Spell" + "Hint"];
const ROOT_PREFIX = "root";

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx|css|json)$/.test(entry.name)) out.push(path);
  }
  return out;
}

describe("P27-03-fix-2 F11: the retired spelling tools are gone", () => {
  it("has no per-voice spelling hint left (a root's hint is the only one kept)", () => {
    const offenders: string[] = [];
    for (const file of ROOTS.flatMap(sourceFiles)) {
      const text = readFileSync(file, "utf8");
      for (const retired of RETIRED) {
        let index = text.indexOf(retired);
        while (index >= 0) {
          const isRoot = text.slice(Math.max(0, index - ROOT_PREFIX.length), index) === ROOT_PREFIX;
          if (!isRoot) offenders.push(`${file}: ${retired}`);
          index = text.indexOf(retired, index + retired.length);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("counts a key-spelled note's octave from its written letter (F3's formula)", () => {
    // A sharp letter keeps its own octave (E♯4 is MIDI 65, not 64) and a flat letter its own (B♭2 is MIDI 46).
    expect(formatNoteNameWithOctave(65, { keyPc: 6, tonality: "major" })).toBe("E♯4");
    expect(formatNoteNameWithOctave(70, { keyPc: 11, tonality: "major" })).toBe("A♯4");
    expect(formatNoteNameWithOctave(70, { keyPc: 8, tonality: "major" })).toBe("B♭4");
    expect(formatNoteNameWithOctave(75, { keyPc: 0, tonality: "minor" })).toBe("E♭5");
    expect(formatNoteNameWithOctave(46, { keyPc: 0, tonality: "minor" })).toBe("B♭2");
  });
});
