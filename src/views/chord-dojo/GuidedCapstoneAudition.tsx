import { useSyncExternalStore, type ReactNode } from "react";
import type { PreviewSound } from "../../audio/chordPreview";
import { playbackController, samePlaybackSource, type PlaybackRequest, type PlayingSource } from "../../audio/playbackController";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { advancedDemoItems } from "../../domain/chordDojo/guidedCourse/advanced/bank";
import { symbol } from "../../domain/chordDojo/recipes";

const demo = advancedDemoItems("capstone").find(item => item.id === "cap-demo-progression");
const source: PlayingSource = { kind: "practice", id: "course-map:capstone:example" };
const beatsPerBar = 4;
const beatsPerChord = 2;
const auditionBpm = 176; // A map audition, about 680 ms per chord, as for the map's other examples.

export function capstoneMapAuditionRequest(sound: PreviewSound): Extract<PlaybackRequest, { type: "timeline" }> | undefined {
  if (demo === undefined || demo.chords.length === 0) return undefined;
  const timeline = demo.chords.map((chord, index) => ({
    eventId: `${demo.id}:${index}`,
    bar: Math.floor(index * beatsPerChord / beatsPerBar) + 1,
    beat: index * beatsPerChord % beatsPerBar + 1,
    durationBeats: beatsPerChord,
    chord: symbol(chord.root, chord.quality),
    confidence: 1, alternatives: [], warnings: [],
  }));
  return {
    type: "timeline", timeline, bpm: auditionBpm, beatsPerBar, sound,
    explicitMidiNotesByEventId: Object.fromEntries(timeline.map((event, index) => [event.eventId, demo.chords[index]!.referenceNotes])),
  };
}

export function stopCapstoneMapAudition() {
  if (playbackController.isPlaying(source)) playbackController.stop();
}

/** Sound only: this component has no question, keyboard, timer, or course progress context. */
export function GuidedCapstoneAudition({ onStart, icon }: { onStart: () => void; icon: ReactNode }) {
  const { sound } = usePreviewSound();
  const playback = useSyncExternalStore(playbackController.subscribe, playbackController.getState, playbackController.getState);
  const status = samePlaybackSource(playback.source, source) ? playback.status : "idle";
  const active = status !== "idle";
  if (demo === undefined || demo.chords.length === 0) return null;
  return <button
    type="button"
    className="gc-btn gc-btn-quiet"
    data-testid="course-capstone-listen"
    data-playback-state={status}
    aria-label={active ? "総合確認の例を止める" : "総合確認の例を聴く"}
    onClick={() => {
      if (playbackController.isPlaying(source)) {
        stopCapstoneMapAudition();
        return;
      }
      const request = capstoneMapAuditionRequest(sound);
      if (request === undefined) return;
      onStart();
      void playbackController.play(source, request).catch(() => { /* The shared controller returns to idle. */ });
    }}
  >{icon}{active ? "止める" : "例を聴く"}</button>;
}
