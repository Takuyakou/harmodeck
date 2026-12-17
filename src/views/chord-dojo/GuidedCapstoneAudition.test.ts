import { describe, expect, it, vi } from "vitest";
import { createPlaybackController, playbackController } from "../../audio/playbackController";
import type { PreviewLifecycleCallbacks } from "../../audio/chordPreview";
import { advancedDemoItems, advancedItemById, advancedSetIds } from "../../domain/chordDojo/guidedCourse/advanced/bank";
import { capstoneMapAuditionRequest, stopCapstoneMapAudition } from "./GuidedCapstoneAudition";

const cadence = advancedDemoItems("capstone").find(item => item.id === "cap-demo-progression")!;
const official = [ ...advancedSetIds("capstone", "sameDay"), ...advancedSetIds("capstone", "delay") ];
const mapSource = { kind: "practice", id: "course-map:capstone:example" } as const;
const pitchSequence = (id: string) => advancedItemById(id)?.chords.map(chord => [chord.root, chord.quality]);

describe("capstone map audition", () => {
  it("books only the authored four-chord demo and never an official question or its complete answer", () => {
    const request = capstoneMapAuditionRequest("piano");
    expect(cadence.setId).toBe("demo");
    expect(cadence.revealCards).toBe(false);
    expect(official).not.toContain(cadence.id);
    expect(official.map(pitchSequence)).not.toContainEqual(pitchSequence(cadence.id));
    expect(request).toMatchObject({ type: "timeline", sound: "piano", beatsPerBar: 4 });
    if (request?.type !== "timeline") throw new Error("Expected the actual map audition request");
    expect(request.timeline.map(event => [event.bar, event.beat, event.durationBeats])).toEqual([[1, 1, 2], [1, 3, 2], [2, 1, 2], [2, 3, 2]]);
    expect(request.timeline.map(event => request.explicitMidiNotesByEventId?.[event.eventId!])).toEqual(cadence.chords.map(chord => chord.referenceNotes));
  });

  it("explicit stop only cancels a still-owned sample, including before audio is ready", () => {
    const request = capstoneMapAuditionRequest("piano")!;
    const stop = vi.fn();
    let callbacks: PreviewLifecycleCallbacks = {};
    const controller = createPlaybackController({
      playChord: async () => undefined,
      playTimeline: async (_events, _bpm, _sound, nextCallbacks) => { callbacks = nextCallbacks; },
      stop,
    });
    const owned = vi.spyOn(playbackController, "isPlaying").mockImplementation(controller.isPlaying);
    const stopOwned = vi.spyOn(playbackController, "stop").mockImplementation(controller.stop);
    try {
      void controller.play(mapSource, request);
      expect(controller.getState().status).toBe("starting");
      stopCapstoneMapAudition();
      expect(stopOwned).toHaveBeenCalledTimes(1);
      callbacks.onStarted?.();
      expect(controller.getState().status).toBe("idle");
      void controller.play({ kind: "practice", id: "another-audition" }, request);
      callbacks.onStarted?.();
      stopCapstoneMapAudition();
      expect(stopOwned).toHaveBeenCalledTimes(1);
      expect(controller.getState().source?.id).toBe("another-audition");
      callbacks.onEnded?.("completed");
      expect(controller.getState().status).toBe("idle");
    } finally {
      owned.mockRestore();
      stopOwned.mockRestore();
    }
  });
});
