import { expect, it } from "vitest";
import { registeredThemeSources, savedDojoPreview } from "./dojoListAudition";
import type { VaultProgression } from "../../domain/chordDojo/collect";

const progression: VaultProgression = {
  key: "vault:example", ideaId: "idea", blockId: "block", name: "Test",
  pinned: false, capturedAt: "2026-01-01T00:00:00.000Z", legacyConfirmed: false,
  beatsPerBar: 3, chordBars: [1, 2, 9],
  range: { index: 1, startBar: 1, endBar: 9 },
  chordBeatRanges: [{ start: 1, end: 3 }, { start: 4, end: 5 }, { start: 24, end: 27 }],
  chords: ["first", "second", "too-late"].map((voicingKey, index) => ({
    chord: { root: index, quality: "maj", label: "C", tensions: [] }, beats: 3, notes: [48 + index, 52 + index],
    source: { ideaId: "idea", blockId: "block", eventId: voicingKey, source: "saved", voicingKey },
  })),
};
it("plays the saved notes and exact onset and duration without flattening rests or meter", () => {
  expect(savedDojoPreview(progression)).toEqual([
    { pitch: 48, startBeat: 1, durationBeats: 2, velocity: 90 },
    { pitch: 52, startBeat: 1, durationBeats: 2, velocity: 90 },
    { pitch: 49, startBeat: 4, durationBeats: 1, velocity: 90 },
    { pitch: 53, startBeat: 4, durationBeats: 1, velocity: 90 },
    { pitch: 50, startBeat: 24, durationBeats: 3, velocity: 90 },
    { pitch: 54, startBeat: 24, durationBeats: 3, velocity: 90 },
  ]);
});
it("chooses only real progression sources using the exact registered voicing in the lesson's bounded span", () => {
  const copied = { ...progression, key: "vault:second" };
  const index = registeredThemeSources([progression, copied]);
  expect(index.get("first")).toEqual([progression, copied]);
  expect(index.get("too-late")).toBeUndefined();
  expect(index.get("not-used-by-the-target")).toBeUndefined();
});
