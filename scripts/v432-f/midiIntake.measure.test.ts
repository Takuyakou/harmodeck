// V432-R F: measure the two intake problems (a 250,000-note file with the sustain pedal, and a tempo of 0)
// against the public functions of src/domain/midi. The fix in src/domain/midi is the lead's.
// The timing run takes minutes, so it runs only with LV_V432_F_MEASURE=1:
//   LV_V432_F_MEASURE=1 npx vitest run scripts/v432-f/midiIntake.measure.test.ts
import { describe, expect, test } from "vitest";
import { analyzeMidi, normalizeNotes, parseMidi } from "../../src/domain/midi";
import { inspectMidiBass } from "../../src/features/bass-practice/midi/import";
import { MIDI_INTAKE_LIMITS } from "../../src/security/intakeBudgets";
import { buildLargeSustainMidi, buildZeroTempoMidi } from "./midiIntakeFixtures";

const measure = process.env.LV_V432_F_MEASURE === "1";
const report = (line: string) => process.stderr.write(`[V432-F] ${line}\n`);

function timed<T>(run: () => T): [T, number] {
  const start = performance.now();
  const result = run();
  return [result, performance.now() - start];
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("V432-R F: the inputs", () => {
  test("the large file holds 250,000 notes and the sustain pedal, inside the intake limits", () => {
    const large = buildLargeSustainMidi();
    const [data, parseMs] = timed(() => parseMidi(large.bytes));
    expect(data.notes).toHaveLength(MIDI_INTAKE_LIMITS.maxNotes);
    expect(data.controlChanges.filter((event) => event.number === 64)).toHaveLength(large.pedalEvents);
    report(`large: ${large.bytes.byteLength} bytes, ${large.noteCount} notes, ${large.pedalEvents} CC64, `
      + `${large.notesEndedByTrackEnd} notes end at the track end, parseMidi ${parseMs.toFixed(0)} ms`);
  });

  test("tempo 0: parseMidi, analyzeMidi and the Bass import stop with the reason (V433 F)", () => {
    const bytes = buildZeroTempoMidi();
    expect(() => parseMidi(bytes)).toThrow(/tempo of 0/i);
    expect(() => analyzeMidi(bytes)).toThrow(/tempo of 0/i);
    expect(() => inspectMidiBass(bytes)).toThrow(/tempo of 0/i);
  });
});

describe.runIf(measure)("V432-R F: timing of the 250,000-note file (3 runs)", () => {
  test("normalizeNotes and the whole import", () => {
    const { bytes } = buildLargeSustainMidi();
    const normalizeRuns: number[] = [];
    const importRuns: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      const data = parseMidi(bytes);
      normalizeRuns.push(timed(() => normalizeNotes(data))[1]);
      // The capture screen's import: vaultStore.analyzeMidiBytes runs analyzeMidi, then parseMidi and normalizeNotes.
      importRuns.push(timed(() => {
        analyzeMidi(bytes);
        normalizeNotes(parseMidi(bytes));
      })[1]);
      report(`run ${run + 1}: normalizeNotes ${normalizeRuns[run].toFixed(0)} ms, import ${importRuns[run].toFixed(0)} ms`);
    }
    report(`median: normalizeNotes ${median(normalizeRuns).toFixed(0)} ms, import ${median(importRuns).toFixed(0)} ms`);
    expect(normalizeRuns).toHaveLength(3);
  }, 60 * 60 * 1000);
});

describe("V432-R F: the fixed behaviour", () => {
  // V433 F: the lead's fix in src/domain/midi
  test("normalizeNotes on the 250,000-note file ends within 2 seconds", () => {
    const data = parseMidi(buildLargeSustainMidi().bytes);
    const [, ms] = timed(() => normalizeNotes(data));
    expect(ms).toBeLessThan(2000);
  });

  // V433 F: the lead's fix in src/domain/midi
  test("a tempo of 0 stops the import with a reason and lets no Infinity through", () => {
    const bytes = buildZeroTempoMidi();
    expect(() => parseMidi(bytes)).toThrow(/tempo of 0/i);
  });
});
