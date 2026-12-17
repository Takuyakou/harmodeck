import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SourceBasslineCapturePanel, sourceBasslineReasonCopy } from "../../components/capture/SourceBasslineCapturePanel";
import { SourceBasslineEditor } from "../../components/capture/SourceBasslineEditor";
import { Modal } from "../../components/Modal";
import type { WorkspaceBasslineRangeControls } from "../../components/correction-workspace/WorkspaceSaveForm";
import type { SaveRange } from "../../domain/correction/saveCandidate";
import { Button, Select } from "../../components/ui";
import type { AnalysisSession } from "../../domain/midi";
import {
  assessManualSourceBasslineCapture,
  editedSourceBasslineSnapshot,
  sourceBasslineAuthorizationKey,
  sourceBasslineCandidateVoices,
  type SourceBasslineSnapshotV1,
  type SourceBasslineCaptureAssessment,
} from "../../domain/sourceBassline";
import type { PlaybackController } from "../../audio/playbackController";
import type { ProgressionBlockCandidate } from "../../domain/types";

/**
 * 元ベースライン for a workspace range (spec v2.4 §10.2): the same assessment and
 * opt-in as the manual range on the old screen, keyed to the range's candidate so
 * a choice made for one range never rides along with another.
 */
export function useWorkspaceBassline(session: AnalysisSession | undefined, fingerprint: string | undefined, beatsPerBar: number, controller?: PlaybackController) {
  const voices = useMemo(() => sourceBasslineCandidateVoices(session), [session]);
  const [voiceId, setVoiceId] = useState(() => voices[0]?.id ?? "");
  const [authorization, setAuthorization] = useState("");
  const [pitchDraft, setPitchDraft] = useState<{ key: string; pitches: ReadonlyMap<number, number> }>();
  const noPitches = useMemo(() => new Map<number, number>(), []);

  // V420-UI-1: the first eligible part is chosen from the start; a part that is gone hands over to the first one.
  useEffect(() => {
    if (voiceId && voices.some((voice) => voice.id === voiceId)) return;
    setVoiceId(voices[0]?.id ?? "");
  }, [voiceId, voices]);

  type SourceBars = { startBar: number; endBar: number };
  const state = (candidate: ProgressionBlockCandidate, sourceBars?: SourceBars, chosenVoice = voiceId) => {
    const target = sourceBars ? { ...candidate, ...sourceBars } : candidate;
    const assessment = assessManualSourceBasslineCapture(session, target, { startBeat: 1, endBeat: beatsPerBar }, beatsPerBar, chosenVoice, fingerprint);
    const authorizationKey = sourceBasslineAuthorizationKey(candidate, chosenVoice, fingerprint);
    const draftKey = JSON.stringify([authorizationKey, assessment.snapshot?.snapshotSignature]);
    return {
      assessment, authorizationKey, draftKey,
      pitches: pitchDraft?.key === draftKey ? pitchDraft.pitches : noPitches,
      optedIn: authorization !== "" && authorization === authorizationKey,
    };
  };

  function panel(candidate: ProgressionBlockCandidate, sourceBars?: SourceBars | null, rangeControls?: WorkspaceBasslineRangeControls) {
    if (!voices.length || sourceBars === null) return null;
    const current = state(candidate, sourceBars);
    return (
      <SourceBasslineCapturePanel
        voices={voices}
        selectedVoiceId={voiceId}
        assessment={current.assessment}
        optedIn={current.optedIn}
        onVoiceChange={(next) => { setVoiceId(next); setAuthorization(""); setPitchDraft(undefined); }}
        onOptInChange={(enabled) => setAuthorization(enabled ? current.authorizationKey : "")}
      >
        {controller ? <BasslineSheet
          key={current.draftKey}
          controller={controller}
          voices={voices}
          range={candidate}
          sourceBars={sourceBars}
          rangeControls={rangeControls ? {
            ...rangeControls,
            changeRange: (next) => {
              const problem = rangeControls.changeRange(next);
              if (!problem) {
                // Old pitch indices and opt-in belong to that actual snapshot only.
                setAuthorization("");
                setPitchDraft(undefined);
              }
              return problem;
            },
          } : undefined}
          bpm={session?.sources.find((source) => source.id === session.masterSourceId)?.representativeBpm}
          initial={{ voiceId, pitches: current.pitches, optedIn: current.optedIn }}
          assessmentFor={(chosenVoice) => state(candidate, sourceBars, chosenVoice).assessment}
          onApply={(draft) => {
            const next = state(candidate, sourceBars, draft.voiceId);
            if (!next.assessment.snapshot) return;
            setVoiceId(draft.voiceId);
            setAuthorization(draft.optedIn ? next.authorizationKey : "");
            setPitchDraft({ key: next.draftKey, pitches: draft.pitches });
          }}
        /> : null}
      </SourceBasslineCapturePanel>
    );
  }

  /** The saved part is the same range and pitches auditioned in the panel. No edits are written to the source MIDI. */
  function forSave(candidate: ProgressionBlockCandidate, sourceBars?: SourceBars | null, allowOmission = true): SourceBasslineSnapshotV1 | undefined | null {
    if (sourceBars === null) return undefined;
    const current = state(candidate, sourceBars);
    if (!current.optedIn) return undefined;
    const snapshot = current.assessment.snapshot && editedSourceBasslineSnapshot(current.assessment.snapshot, current.pitches);
    return snapshot ?? (allowOmission && globalThis.confirm("元ベースラインを付けられません。コード進行だけを保存しますか？") ? undefined : null);
  }

  return { panel, forSave, optedIn: (candidate: ProgressionBlockCandidate) => state(candidate).optedIn };
}


type BasslineDraft = {
  voiceId: string;
  pitches: ReadonlyMap<number, number>;
  optedIn: boolean;
};

/** The reviewed sheet stages all changes until Apply. The real save form remains the final commit. */
function BasslineSheet({ controller, voices, initial, assessmentFor, onApply, range, sourceBars, bpm, rangeControls }: {
  controller: PlaybackController;
  voices: Readonly<AnalysisSession["voices"]>;
  initial: BasslineDraft;
  assessmentFor: (voiceId: string) => SourceBasslineCaptureAssessment;
  onApply: (draft: BasslineDraft) => void;
  range: Pick<ProgressionBlockCandidate, "startBar" | "endBar">;
  sourceBars: SaveRange | undefined;
  rangeControls: WorkspaceBasslineRangeControls | undefined;
  bpm: number | undefined;
}) {
  const [draft, setDraft] = useState<BasslineDraft | null>(() => rangeControls?.reopen ? initial : null);
  const [scopeDraft, setScopeDraft] = useState<{ start: string; end: string }>();
  const [pending, setPending] = useState<{ next: SaveRange | undefined }>();
  const [scopeError, setScopeError] = useState<string>();
  const scopeStartRef = useRef<HTMLInputElement>(null);
  const rangeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const id = useId();
  const backRef = useRef<HTMLButtonElement>(null);
  const choosingScope = Boolean(scopeDraft);
  useEffect(() => {
    if (choosingScope) scopeStartRef.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      rangeButtonRef.current?.focus();
    }
  }, [choosingScope]);
  const backToBass = () => {
    returnFocus.current = true;
    setScopeDraft(undefined);
    setPending(undefined);
    setScopeError(undefined);
  };
  const close = () => { setDraft(null); rangeControls?.close(); };
  const applyScope = (next: SaveRange | undefined) => {
    const problem = rangeControls?.changeRange(next);
    if (problem) { setScopeError(problem); setPending(undefined); }
  };
  const requestScope = (next: SaveRange | undefined) => {
    if (!rangeControls || !draft) return;
    const bounds = rangeControls.bounds;
    if (next && (!Number.isSafeInteger(next.startBar) || !Number.isSafeInteger(next.endBar)
      || next.startBar < bounds.startBar || next.endBar > bounds.endBar || next.startBar > next.endBar)) {
      setScopeError(`${bounds.startBar}〜${bounds.endBar}小節の中で、開始と終了を正しい順に指定してください。`);
      return;
    }
    setScopeError(undefined);
    if ((!next && rangeControls.whole) || (next && !rangeControls.whole && next.startBar === range.startBar && next.endBar === range.endBar)) {
      backToBass();
      return;
    }
    const changed = draft.voiceId !== initial.voiceId || draft.optedIn !== initial.optedIn
      || draft.pitches.size !== initial.pitches.size || [...draft.pitches].some(([i, pitch]) => initial.pitches.get(i) !== pitch);
    // Apply closes the sheet; it does not save the progression. Previously applied range-local work
    // therefore needs the same explicit confirmation before the user leaves its range.
    if (changed || initial.pitches.size > 0 || initial.optedIn) setPending({ next });
    else applyScope(next);
  };
  const assessment = draft ? assessmentFor(draft.voiceId) : undefined;
  const snapshot = assessment?.snapshot;
  const rangeText = (span: Pick<ProgressionBlockCandidate, "startBar" | "endBar">) =>
    span.startBar === span.endBar ? `${span.startBar} 小節` : `${span.startBar}〜${span.endBar} 小節`;
  return <>
    <Button type="button" variant="secondary" data-testid="source-bassline-open" aria-haspopup="dialog"
      aria-expanded={draft !== null} onClick={() => setDraft(initial)}>元のベースラインを確認・調整</Button>
    {draft && assessment ? <Modal onClose={choosingScope ? backToBass : close} ariaLabelledBy={id} initialFocusRef={backRef}
      panelClassName="lv-r6-bass-sheet" layerClassName="lv-r6-bass-sheet-layer">
      {scopeDraft && rangeControls ? <>
        <h2 id={id}>保存する範囲</h2>
        <p>候補の範囲を小節で選びます。現在の範囲：{rangeText(range)}</p>
        <form className="lv-r6-bass-range-form" onSubmit={(event) => {
          event.preventDefault();
          requestScope({ startBar: Number(scopeDraft.start), endBar: Number(scopeDraft.end) });
        }} noValidate>
          <div className="lv-r6-bass-range-fields">
            <label>開始小節<input type="number" inputMode="numeric" autoComplete="off" min={rangeControls.bounds.startBar} max={rangeControls.bounds.endBar}
              ref={scopeStartRef} value={scopeDraft.start} onChange={event => {
                setScopeDraft({ ...scopeDraft, start: event.currentTarget.value }); setPending(undefined); setScopeError(undefined);
              }} /></label>
            <label>終了小節<input type="number" inputMode="numeric" autoComplete="off" min={rangeControls.bounds.startBar} max={rangeControls.bounds.endBar}
              value={scopeDraft.end} onChange={event => {
                setScopeDraft({ ...scopeDraft, end: event.currentTarget.value }); setPending(undefined); setScopeError(undefined);
              }} /></label>
            <button type="button" className="lv-cw-btn" onClick={() => {
              const bar = Math.min(rangeControls.bounds.endBar, Math.max(rangeControls.bounds.startBar, rangeControls.currentBar));
              setScopeDraft({ start: String(bar), end: String(Math.max(bar, Number(scopeDraft.end) || bar)) });
              setPending(undefined); setScopeError(undefined);
            }}>選択中の小節から</button>
          </div>
          {scopeError ? <p className="lv-r6-bass-range-error" role="alert">{scopeError}</p> : null}
          {pending ? <div className="lv-r6-bass-range-confirm">
            <p role="alert">この範囲のベースラインに未反映または保存前の編集・保存設定があります。範囲を変えると引き継がれません。</p>
            <button type="button" className="lv-cw-btn" onClick={() => setPending(undefined)}>編集を残す</button>
            <button type="button" className="lv-cw-btn" data-kind="accent" onClick={() => applyScope(pending.next)}>編集を破棄して範囲を変更</button>
          </div> : null}
          <div className="lv-cw-structure-actions">
            <button type="button" className="lv-cw-btn" onClick={backToBass}>戻る</button>
            <button type="button" className="lv-cw-btn" onClick={() => requestScope(undefined)}>曲全体</button>
            <Button type="submit" variant="primary">この範囲にする</Button>
          </div>
        </form>
      </> : <>
      <h2 id={id}>元のベースライン</h2>
      <p>保存する範囲{"\u3000"}<strong>{rangeText(range)}</strong>
        {sourceBars && sourceBars.startBar !== range.startBar ? <small>{"\u3000"}元 MIDI: {rangeText(sourceBars)}</small> : null}
      </p>
      <label className="lv-r6-bass-part">パート
        <Select value={draft.voiceId} aria-label="編集するベースのパート"
          onChange={(event) => setDraft({ voiceId: event.currentTarget.value, pitches: new Map(), optedIn: false })}>
          {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.displayName}</option>)}
        </Select>
      </label>
      {snapshot ? <SourceBasslineEditor
        key={snapshot.snapshotSignature}
        snapshot={snapshot}
        startBar={range.startBar}
        editing={{
          key: snapshot.snapshotSignature,
          controller,
          ...(bpm === undefined ? {} : { bpm }),
          pitches: draft.pitches,
          onPitch: (index, pitch) => {
            setDraft((value) => {
              if (!value) return value;
              const pitches = new Map(value.pitches);
              if (snapshot.notes[index]?.pitch === pitch) pitches.delete(index);
              else pitches.set(index, pitch);
              return { ...value, pitches };
            });
          },
          onReset: () => setDraft(value => value ? { ...value, pitches: new Map() } : value),
        }}
      /> : <p role="status">{sourceBasslineReasonCopy(assessment.reason)}</p>}
      <label className="lv-r6-bass-opt">
        <input type="checkbox" checked={Boolean(snapshot) && draft.optedIn} disabled={!snapshot}
          onChange={(event) => {
            const optedIn = event.currentTarget.checked;
            setDraft(value => value ? { ...value, optedIn } : value);
          }} />
        元のベースラインも保存する
      </label>
      <div className="lv-cw-structure-actions">
        {rangeControls ? <button type="button" className="lv-cw-btn lv-r6-bass-range-open" ref={rangeButtonRef}
          onClick={() => setScopeDraft({ start: String(range.startBar), end: String(range.endBar) })}>
          範囲を選ぶ
        </button> : null}
        <button type="button" className="lv-cw-btn" onClick={close} ref={backRef}>戻る</button>
        <Button type="button" variant="primary" disabled={!snapshot} onClick={() => { onApply(draft); close(); }}>反映</Button>
      </div>
      </>}
    </Modal> : null}
  </>;
}
