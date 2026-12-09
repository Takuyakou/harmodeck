import { useEffect, useState } from "react";
import { subscribePreviewStart, type PreviewStartInfo } from "./chordPreview";
import { playbackController, samePlaybackSource, type PlayingSource } from "./playbackController";
import { usePlaybackState } from "../hooks/usePlaybackState";

/**
 * V431o: the booking time of the playback that plays `source`, captured when that playback announced itself.
 *
 * V431h made the screens count from `getLastPreviewStartInfo()`. That global belongs to whichever playback
 * started last, so a Home playback could hand its old start time to the Vault editor (the line jumped to the
 * end). The controller's callback carries no info and `playbackController.ts` is frozen, so this hook keeps
 * the announcement that arrives while the controller says `source` is the one starting.
 *
 * Returns `null` while the playback is ours but its announcement has not reached React yet: the callers hold
 * the line at the head for that frame instead of counting from the press (which would lead the sound).
 */
export function usePlaybackStartInfo(source: PlayingSource): PreviewStartInfo | null | undefined {
  const playback = usePlaybackState();
  const key = `${source.kind}:${source.id}`;
  const [start, setStart] = useState<{ readonly key: string; readonly info: PreviewStartInfo | undefined; readonly at: number }>();
  useEffect(() => {
    setStart(undefined);
    return subscribePreviewStart((info) => {
      if (!samePlaybackSource(playbackController.getState().source, source)) return;
      setStart({ key: `${source.kind}:${source.id}`, info, at: performance.now() });
    });
  }, [source.kind, source.id]);
  const mine = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  if (!mine) return undefined;
  if (!start || start.key !== key || playback.startedAt === undefined) return null;
  // The announcement arrives a few ms before the controller stamps `startedAt` for the same playback. If the
  // two are far apart, the captured time belongs to an earlier play of this same source: hold, do not jump.
  return Math.abs(playback.startedAt - start.at) < 500 ? start.info : null;
}
