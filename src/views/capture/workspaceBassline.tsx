import { useEffect, useMemo, useState } from "react";
import { SourceBasslineCapturePanel } from "../../components/capture/SourceBasslineCapturePanel";
import type { AnalysisSession } from "../../domain/midi";
import {
  assessManualSourceBasslineCapture,
  sourceBasslineAuthorizationKey,
  sourceBasslineCandidateVoices,
  type SourceBasslineSnapshotV1,
} from "../../domain/sourceBassline";
import type { ProgressionBlockCandidate } from "../../domain/types";

/**
 * 元ベースライン for a workspace range (spec v2.4 §10.2): the same assessment and
 * opt-in as the manual range on the old screen, keyed to the range's candidate so
 * a choice made for one range never rides along with another.
 */
export function useWorkspaceBassline(session: AnalysisSession | undefined, fingerprint: string | undefined, beatsPerBar: number) {
  const voices = useMemo(() => sourceBasslineCandidateVoices(session), [session]);
  const [voiceId, setVoiceId] = useState(() => voices[0]?.id ?? "");
  const [authorization, setAuthorization] = useState("");

  // V420-UI-1: the first eligible part is chosen from the start; a part that is gone hands over to the first one.
  useEffect(() => {
    if (voiceId && voices.some((voice) => voice.id === voiceId)) return;
    setVoiceId(voices[0]?.id ?? "");
  }, [voiceId, voices]);

  const state = (candidate: ProgressionBlockCandidate) => {
    const assessment = assessManualSourceBasslineCapture(session, candidate, { startBeat: 1, endBeat: beatsPerBar }, beatsPerBar, voiceId, fingerprint);
    const authorizationKey = sourceBasslineAuthorizationKey(candidate, voiceId, fingerprint);
    return {
      assessment,
      authorizationKey,
      rangeSelected: assessment.snapshot !== undefined,
      optedIn: authorization !== "" && authorization === authorizationKey,
    };
  };

  function panel(candidate: ProgressionBlockCandidate) {
    if (!voices.length) return null;
    const current = state(candidate);
    return (
      <SourceBasslineCapturePanel
        voices={voices}
        selectedVoiceId={voiceId}
        assessment={current.assessment}
        optedIn={current.optedIn}
        onVoiceChange={(next) => { setVoiceId(next); setAuthorization(""); }}
        onOptInChange={(enabled) => setAuthorization(enabled ? current.authorizationKey : "")}
      />
    );
  }

  /**
   * undefined = save without it; null = the person cancelled.
   * P17-02: `sourceBars` is where this range lived in the original MIDI (one source
   * bar range), or null when the range crosses a cut — then no bass is taken at all.
   */
  function forSave(candidate: ProgressionBlockCandidate, sourceBars?: { startBar: number; endBar: number } | null): SourceBasslineSnapshotV1 | undefined | null {
    if (sourceBars === null) return undefined;
    const current = state(candidate);
    if (!current.optedIn) return undefined;
    if (!(current.rangeSelected && current.assessment.snapshot)) {
      return globalThis.confirm("元ベースラインを付けられません。コード進行だけを保存しますか？") ? undefined : null;
    }
    if (!sourceBars || (sourceBars.startBar === candidate.startBar && sourceBars.endBar === candidate.endBar)) {
      return current.assessment.snapshot;
    }
    const mapped = assessManualSourceBasslineCapture(
      session,
      { ...candidate, startBar: sourceBars.startBar, endBar: sourceBars.endBar },
      { startBeat: 1, endBeat: beatsPerBar },
      beatsPerBar,
      voiceId,
      fingerprint,
    );
    return mapped.snapshot ?? (globalThis.confirm("元ベースラインを付けられません。コード進行だけを保存しますか？") ? undefined : null);
  }

  return { panel, forSave, optedIn: (candidate: ProgressionBlockCandidate) => state(candidate).optedIn };
}
