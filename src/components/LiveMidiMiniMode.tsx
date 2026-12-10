import { ArrowLeft, RefreshCw, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useStore } from "zustand";
import { playbackController, type PlayingSource } from "../audio/playbackController";
import { noteNameFromPitchClass } from "../domain/chords";
import { historyToSavedProgressionBlock } from "../domain/liveMidi/historyImport";
import type { AppCopy } from "../i18n";
import { connectionController } from "../liveMidi/connectionController";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { useMidiConnection } from "../liveMidi/useMidiConnection";
import type { LiveMidiWindowSnapshot } from "../liveMidi/windowProtocol";
import { useGlobalBpm } from "./GlobalBpmProvider";
import { PlayToggle } from "./PlayToggle";
import { usePreviewSound } from "./PreviewSoundProvider";
import { Button, HoverTip, IconButton, Select, StatusMessage } from "./ui";
import { LiveMidiKeyStrip } from "./LiveMidiKeyStrip";
import { TruncText } from "./ui/TruncText";

/** How many chords of the trail the bottom row shows (the newest is on the right). */
const TRAIL_LENGTH = 9;
const HISTORY_SOURCE: PlayingSource = { kind: "capture", id: "live-midi-mini:history" };

/** P23-18: the small Live MIDI window. One row of controls, the chord, an 88-key strip, the trail. */
export function LiveMidiMiniMode({
  copy,
  snapshot,
  onShowMain,
  onBack,
  onRefreshDevices,
  onSelectDevice,
  onSave,
  onClearHistory,
  onRemoveHistoryEntry,
}: {
  copy: AppCopy["liveMidi"];
  snapshot?: LiveMidiWindowSnapshot;
  onShowMain?: () => void;
  onBack?: () => void;
  onRefreshDevices?: () => void;
  onSelectDevice?: (backendId: string) => void;
  /** Closes the small window; the save dialog opens when chords were played. */
  onSave?: () => void;
  /** Empties the trail. Without it, the store of this window is emptied. */
  onClearHistory?: () => void;
  /** V401-01: drops one chord of the trail (the × that shows on a chip while the pointer is over it). */
  onRemoveHistoryEntry?: (id: string) => void;
}) {
  const localDevices = useStore(defaultLiveMidiStore, (state) => state.devices);
  const localSelected = useStore(defaultLiveMidiStore, (state) => state.selected);
  const localStatus = useStore(defaultLiveMidiStore, (state) => state.status);
  const localView = useMidiConnection();
  const localError = useStore(defaultLiveMidiStore, (state) => state.error);
  const localInstant = useStore(defaultLiveMidiStore, (state) => state.instant);
  const localProvisionalChord = useStore(defaultLiveMidiStore, (state) => state.provisionalChord);
  const localConfirmedChord = useStore(defaultLiveMidiStore, (state) => state.confirmedChord);
  const localHistory = useStore(defaultLiveMidiStore, (state) => state.history);
  // The web preview talks to the one connection controller as well (P14 §2).
  const localSelectDevice = connectionController.chooseDevice;
  const localRefreshDevices = connectionController.refreshDevices;
  const localClearSession = useStore(defaultLiveMidiStore, (state) => state.clearSession);
  const localRemoveHistoryEntry = useStore(defaultLiveMidiStore, (state) => state.removeHistoryEntry);
  const devices = snapshot?.devices ?? localDevices;
  const selected = snapshot?.selected ?? localSelected;
  const status = snapshot?.status ?? localStatus;
  const connection = { kind: snapshot?.kind ?? localView.kind, label: snapshot?.label ?? localView.label };
  const error = snapshot?.error ?? localError;
  const instant = snapshot?.instant ?? localInstant;
  const provisionalChord = snapshot?.provisionalChord ?? localProvisionalChord;
  const confirmedChord = snapshot?.confirmedChord ?? localConfirmedChord;
  const history = snapshot?.history ?? localHistory;
  const displayedChord = provisionalChord ?? confirmedChord;
  const waiting = displayedChord.label === "—";
  const detectionState = provisionalChord
    ? copy.provisional
    : waiting
      ? copy.waitingForChord
      : copy.confirmed;
  const refreshDevices = () => {
    if (onRefreshDevices) onRefreshDevices();
    else void localRefreshDevices();
  };
  const clearHistory = () => {
    if (onClearHistory) onClearHistory();
    else localClearSession();
  };
  const removeHistoryEntry = (id: string) => {
    if (onRemoveHistoryEntry) onRemoveHistoryEntry(id);
    else localRemoveHistoryEntry(id);
  };
  const save = onSave ?? onShowMain ?? onBack;
  // Nothing is connected and nothing is sounding: say so instead of an empty chord.
  const noDevice = !error && devices.length === 0 && instant.notes.length === 0 && waiting;
  const trail = history.slice(-TRAIL_LENGTH);
  // V432-1 U9: the played chords, one bar each in the order played (as the save dialog's 選んだ範囲を聴く).
  const { sound } = usePreviewSound();
  const { bpm } = useGlobalBpm();
  const historyTimeline = useMemo(
    () => historyToSavedProgressionBlock(history, 0, history.length, { id: "live-midi-mini-preview", capturedAt: "" })?.chords ?? [],
    [history],
  );
  // A snapshot brings a new array each time; only a real change of the chords (added, removed, reset) stops the play.
  const historyKey = history.map((entry) => entry.id).join(" ");
  useEffect(() => {
    if (playbackController.isPlaying(HISTORY_SOURCE)) playbackController.stop();
  }, [historyKey]);

  return (
    <main className="lv-live-mini">
      <header className="lv-live-mini-head">
        <Button className="lv-tip-host" variant="ghost" size="sm" aria-label={copy.showMain} onClick={onShowMain ?? onBack}>
          <ArrowLeft aria-hidden="true" size={16} />
          <span className="lv-live-mini-back-text">メイン画面</span>
          <HoverTip placement="top" start>{copy.showMain}</HoverTip>
        </Button>
        <label className="lv-live-mini-device" data-status={status} data-midi-kind={connection.kind}>
          <span className="lv-live-mini-dot" aria-hidden="true" />
          <span className="sr-only">{copy.chooseDevice}</span>
          <Select
            wrapperClassName="min-w-0 flex-1"
            className="w-full"
            value={selected?.backendId ?? ""}
            onChange={(event) => {
              if (onSelectDevice) onSelectDevice(event.target.value);
              else void localSelectDevice(event.target.value);
            }}
          >
            <option value="">{devices.length === 0 ? copy.noDevices : copy.chooseDevice}</option>
            {devices.map((device) => <option key={device.backendId} value={device.backendId}>{device.name}</option>)}
          </Select>
        </label>
        <IconButton variant="ghost" onClick={refreshDevices} label={copy.refreshDevices} title="" className="lv-tip-host">
          <RefreshCw aria-hidden="true" size={16} />
          <HoverTip>機器一覧を更新</HoverTip>
        </IconButton>
      </header>
      <span className="sr-only" role="status" aria-live="polite">{connection.label}</span>

      <section className="lv-live-mini-chord" data-live-midi-current-chord aria-labelledby="live-midi-mini-title">
        <h2 id="live-midi-mini-title" className="sr-only">{copy.currentChord}</h2>
        {error ? (
          <StatusMessage
            tone="error"
            title={copy.openFailed}
            className="max-w-full p-2 text-left text-xs"
            action={(
              <Button variant="neutral" size="sm" onClick={refreshDevices}>
                <RefreshCw aria-hidden="true" size={16} />
                {copy.refreshDevices}
              </Button>
            )}
          >
            <TruncText as="p" className="truncate" text={error} />
          </StatusMessage>
        ) : noDevice ? (
          <div className="lv-live-mini-message" data-testid="live-midi-mini-no-device">
            <p className="lv-live-mini-message-title">MIDI 機器がつながっていません</p>
            <p className="lv-live-mini-message-text">鍵盤をつなぐと、自動で見つけます。</p>
            <Button variant="neutral" size="sm" onClick={refreshDevices}>再検出</Button>
          </div>
        ) : (
          <>
            <span className="lv-live-mini-badge" data-detection-state={detectionState}>{detectionState}</span>
            <div className="lv-live-mini-label-row" aria-live="polite" aria-atomic="true">
              <svg className="lv-live-mini-piano" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M8 5v8M12 5v8M16 5v8M6 13v6M10 13v6M14 13v6M18 13v6" />
              </svg>
              <strong className="lv-live-mini-label" data-waiting={waiting || undefined}>{displayedChord.label}</strong>
            </div>
            {instant.noteNames.length > 0 ? (
              <p className="lv-live-mini-notes">
                {copy.notes}: {instant.noteNames.join(" · ")}
                <span className="lv-live-mini-notes-gap" aria-hidden="true">·</span>
                {copy.bass}: {instant.bass === undefined ? "—" : noteNameFromPitchClass(instant.bass)}
              </p>
            ) : (
              <p className="lv-live-mini-notes" data-testid="live-midi-mini-hint">
                {waiting ? "鍵盤を弾くと、コード名が出ます。" : "鍵盤から手を離しています。"}
              </p>
            )}
          </>
        )}
      </section>

      <LiveMidiKeyStrip pressed={instant.notes} testId="live-midi-mini-keys" />

      <section className="lv-live-mini-foot" aria-label={copy.history}>
        <div className="lv-live-mini-trail" data-testid="live-midi-mini-trail">
          {trail.length > 0 ? trail.map((entry, index) => (
            <span key={entry.id} className="lv-live-mini-history-chip" data-last={index === trail.length - 1 || undefined}>
              <span className="lv-live-mini-history-label">{entry.label}</span>
              <button
                type="button"
                className="lv-live-mini-history-remove lv-tip-host"
                aria-label={`${entry.label} を消す`}
                onClick={() => removeHistoryEntry(entry.id)}
              >
                <X aria-hidden="true" size={16} />
                <HoverTip>{`${entry.label} を消す`}</HoverTip>
              </button>
            </span>
          )) : <span className="lv-live-mini-trail-empty">弾いたコードが、ここに並びます。</span>}
        </div>
        {history.length > 0 ? (
          <>
            <span className="lv-live-mini-count" data-testid="live-midi-mini-count"><b>{history.length}</b> 個</span>
            {/* V401-01: three ways to drop chords — one chip's ×, the newest chord here, or the whole trail with ↺. */}
            <IconButton
              variant="ghost"
              data-testid="live-midi-mini-delete-last"
              onClick={() => {
                const last = history[history.length - 1];
                if (last) removeHistoryEntry(last.id);
              }}
              label="直近の1個を消す"
              title=""
              className="lv-tip-host"
            >
              <Trash2 aria-hidden="true" size={16} />
              <HoverTip>直近の1個を消す</HoverTip>
            </IconButton>
            <IconButton variant="ghost" data-testid="live-midi-mini-reset" onClick={clearHistory} label="弾いた並びをリセット" title="" className="lv-tip-host">
              <RotateCcw aria-hidden="true" size={16} />
              <HoverTip>弾いた並びをリセット</HoverTip>
            </IconButton>
          </>
        ) : null}
        {/* An empty timeline sounds nothing, so the toggle stays pressable with no chords (V432-1 U9). */}
        <PlayToggle
          source={HISTORY_SOURCE}
          request={{ type: "timeline", timeline: historyTimeline, bpm, sound, beatsPerBar: 4 }}
          playLabel="弾いたコードを聴く"
          stopLabel="止める"
          className="lv-button-ghost inline-flex h-10 min-h-10 w-10 shrink-0 items-center justify-center"
          showLabel={false}
        />
        <Button variant="primary" size="sm" data-testid="live-midi-mini-save" className="lv-tip-host" disabled={history.length === 0} onClick={save}>
          保存
          <HoverTip placement="top">窓を閉じて、保存の窓を開きます</HoverTip>
        </Button>
      </section>
    </main>
  );
}