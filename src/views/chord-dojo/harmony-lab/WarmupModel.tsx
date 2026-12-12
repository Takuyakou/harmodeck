import { Play, Square } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { audibleAudioTime } from "../../../audio/audibleClock";
import { getLastPreviewStartInfo } from "../../../audio/chordPreview";
import { playbackController } from "../../../audio/playbackController";
import { useGlobalBpm } from "../../../components/GlobalBpmProvider";
import { usePreviewSound } from "../../../components/PreviewSoundProvider";
import { Button } from "../../../components/ui";
import { harmonyLabSourceId } from "./harmonyLabAudio";
import { modelNotes, type ModelStep, type WarmupModel } from "./warmupModelPlayback";

interface Run {
  model: WarmupModel;
  bpm: number;
  index: number;
  frame: number;
}

export function useWarmupModel(id: "ten-triads-model" | "loop24-model") {
  const { bpm } = useGlobalBpm();
  const { sound } = usePreviewSound();
  const live = useRef<Run>();
  const [model, setModel] = useState<WarmupModel>();
  const [step, setStep] = useState<ModelStep>();

  const stop = useCallback(() => {
    if (!live.current) return;
    cancelAnimationFrame(live.current.frame);
    live.current = undefined;
    setStep(undefined);
    setModel(undefined);
    if (playbackController.isPlaying({ kind: "practice", id: harmonyLabSourceId(id) })) playbackController.stop();
  }, [id]);
  useLayoutEffect(() => stop, [stop]);

  const play = useCallback((score: WarmupModel, from = 0) => {
    const previous = live.current;
    if (previous) cancelAnimationFrame(previous.frame);
    const run: Run = { model: score, bpm, index: from, frame: 0 };
    live.current = run;
    setModel(score);
    if (previous?.model !== score) setStep(undefined);
    const ended = () => { if (live.current === run) stop(); };
    const notes = modelNotes(score, bpm, from);
    const endBeat = notes[notes.length - 1]!.startBeat + 1;
    void playbackController.play({ kind: "practice", id: harmonyLabSourceId(id) }, {
      type: "notes", notes, bpm, sound,
    }, {
      onEnded: ended,
      onStarted() {
        if (live.current !== run) return;
        const start = getLastPreviewStartInfo()?.audioStartTime ?? audibleAudioTime();
        let shown = -1;
        const tick = (frameTime: number) => {
          if (live.current !== run) return;
          // Read the audible clock at this frame's timestamp, independent of callback order.
          const frameAudio = audibleAudioTime() - (performance.now() - frameTime) / 1000;
          const beat = (frameAudio - start) * bpm / 60;
          if (beat >= endBeat) { ended(); return; }
          if (beat >= 0) {
            run.index = Math.min(score.steps.length - 1, from + Math.floor(beat / score.interval));
            if (shown !== run.index) {
              shown = run.index;
              flushSync(() => setStep(score.steps[shown]));
            }
          }
          run.frame = requestAnimationFrame(tick);
        };
        run.frame = requestAnimationFrame(tick);
      },
    }).catch(ended);
  }, [bpm, id, sound]);

  useLayoutEffect(() => {
    const run = live.current;
    if (run && run.bpm !== bpm) play(run.model, run.index);
  }, [bpm, play]);

  function toggle(score: WarmupModel) {
    const run = live.current;
    if (run && (score.previewCard === undefined || score.previewCard === run.model.previewCard)) stop();
    else play(score);
  }
  return { stop, toggle, model, step };
}

// Select a clicked card immediately. Only the audio clock may light a sounding note.
export function warmupPosition(model: WarmupModel | undefined, step: ModelStep | undefined, practiceCard: number, practiceNote: number) {
  const preview = model?.previewCard !== undefined;
  const currentCard = model?.previewCard ?? step?.card ?? practiceCard;
  return {
    preview, currentCard,
    noteInCard: step?.index ?? (preview ? -1 : practiceNote),
    progressCard: preview ? practiceCard : currentCard,
  };
}

export function ModelButton({ playing, onClick }: { playing: boolean; onClick: () => void }) {
  const Icon = playing ? Square : Play;
  return <Button className="hl-model dojo-primary" aria-pressed={playing} size="sm" onClick={onClick}>
    <Icon aria-hidden="true" size={16} fill="currentColor" />{playing ? "止める" : "お手本を聴く"}
  </Button>;
}
