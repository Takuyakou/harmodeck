import { ArrowLeft, Piano, RefreshCw, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { playbackController, type PlayingSource } from "../audio/playbackController";
import { noteNameFromPitchClass } from "../domain/chords";
import { keyTonicName } from "../domain/displayLabels";
import { historyToSavedProgressionBlock, liveHistoryKey } from "../domain/liveMidi/historyImport";
import type { AppCopy } from "../i18n";
import { connectionController } from "../liveMidi/connectionController";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { useMidiConnection } from "../liveMidi/useMidiConnection";
import type { LiveMidiWindowSnapshot } from "../liveMidi/windowProtocol";
import { displayChordLabel, displayDegreeLabel } from "../ui/chordText";
import { useTimelinePlayhead } from "../views/home/timelinePlayhead";
import { auditionSavedChord } from "../views/chordAudition";
import { cardHarmony } from "./correction-workspace/cardHarmony";
import { useGlobalBpm } from "./GlobalBpmProvider";
import { PlayToggle } from "./PlayToggle";
import { usePreviewSound } from "./PreviewSoundProvider";
import { Button, HoverTip, IconButton, Select, StatusMessage } from "./ui";
import { ChordName } from "./ChordName";
import { LiveMidiKeyStrip } from "./LiveMidiKeyStrip";
import { TruncText } from "./ui/TruncText";

const HISTORY_SOURCE: PlayingSource = { kind: "capture", id: "live-midi-mini:history" };

/** P23-18: the small Live MIDI window. One row of controls, the chord, the played chord cards, then the 88 keys. */
export function LiveMidiMiniMode({
  copy,
  snapshot,
  showDegrees = false,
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
  /** V434-RUN E: the Deck's 「度数を出す」 setting; false when this window cannot read it. */
  showDegrees?: boolean;
  onShowMain?: () => void;
  onBack?: () => void;
  onRefreshDevices?: () => void;
  onSelectDevice?: (backendId: string) => void;
  /** Closes the small window; the save dialog opens when chords were played. */
  onSave?: () => void;
  /** Empties the trail. Without it, the store of this window is emptied. */
  onClearHistory?: () => void;
  /** V401-01: drops one chord of the trail (the × that shows on a card while the pointer is over it). */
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
  // Keep only a visual reference. No held keys or detector state survive release.
  const previous = waiting && instant.notes.length === 0 && connection.kind === "connected"
    ? history[history.length - 1] : undefined;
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
  // V434-RUN E: every played chord stays in the one column (the old 9-card limit is gone).
  const trail = history;
  const { sound } = usePreviewSound();
  const { bpm } = useGlobalBpm();
  const historyTimeline = useMemo(
    () => historyToSavedProgressionBlock(history, 0, history.length, { id: "live-midi-mini-preview", capturedAt: "" })?.chords ?? [],
    [history],
  );
  // The same block the save builds, so a card's audition is that progression's chord.
  const historyBlock = useMemo(
    () => historyToSavedProgressionBlock(history, 0, history.length, { id: "live-midi-mini-preview", capturedAt: "" }),
    [history],
  );
  // V434-RUN E: the key settles from the played order (3+ chords, 3+ kinds, fit 0.6), with 1 chord = 4 beats,
  // exactly as the save's Live MIDI import reads it.
  const historyKey = history.map((entry) => entry.id).join(" ");
  const key = useMemo(() => liveHistoryKey(history, 0, history.length), [historyKey]);
  const harmony = useMemo(
    () => (key === undefined ? new Map() : cardHarmony(history.map((entry, index) => ({ id: entry.id, name: entry.chord, start: index * 4 })), key)),
    [historyKey, key],
  );
  const playhead = useTimelinePlayhead(HISTORY_SOURCE, historyTimeline, bpm, 4);
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;
  const trailRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const wasPlayingRef = useRef(false);
  const [masked, setMasked] = useState(false);
  // A snapshot brings a new array each time; only a real change of the chords (added, removed, reset) stops the play.
  useEffect(() => {
    if (playbackController.isPlaying(HISTORY_SOURCE)) playbackController.stop();
  }, [historyKey]);

  const scrollToRight = (behavior: ScrollBehavior) => {
    const element = trailRef.current;
    if (!element) return;
    if (typeof element.scrollTo === "function") element.scrollTo({ left: element.scrollWidth, behavior });
    else element.scrollLeft = element.scrollWidth;
  };
  const updateMask = () => {
    const element = trailRef.current;
    if (element) setMasked(element.scrollLeft > 1);
  };
  // A new chord goes back to the right edge (the newest is there).
  useLayoutEffect(() => {
    scrollToRight("auto");
    updateMask();
  }, [historyKey]);
  useEffect(() => {
    const element = trailRef.current;
    if (!element) return undefined;
    element.addEventListener("scroll", updateMask, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateMask);
    observer?.observe(element);
    updateMask();
    return () => {
      element.removeEventListener("scroll", updateMask);
      observer?.disconnect();
    };
  }, []);
  // The vertical wheel over the cards moves the column sideways; a hand turn stops the playhead's follow.
  useEffect(() => {
    const element = trailRef.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      const delta = event.deltaY || event.deltaX;
      if (!delta) return;
      event.preventDefault();
      if (playheadRef.current >= 0) followRef.current = false;
      element.scrollLeft += delta;
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);
  // The sounding card stays in view from the oldest one on; when the play ends, the column goes back to the newest.
  useEffect(() => {
    const element = trailRef.current;
    if (!element) return;
    if (playhead >= 0) {
      if (!wasPlayingRef.current) followRef.current = true;
      wasPlayingRef.current = true;
      if (!followRef.current) return;
      const card = element.querySelectorAll<HTMLElement>(".lv-live-mini-card")[playhead];
      if (!card) return;
      const left = card.offsetLeft;
      const right = left + card.offsetWidth;
      if (left < element.scrollLeft) {
        if (typeof element.scrollTo === "function") element.scrollTo({ left: Math.max(0, left - 2), behavior: "smooth" });
        else element.scrollLeft = Math.max(0, left - 2);
      } else if (right > element.scrollLeft + element.clientWidth) {
        const target = right - element.clientWidth + 2;
        if (typeof element.scrollTo === "function") element.scrollTo({ left: target, behavior: "smooth" });
        else element.scrollLeft = target;
      }
    } else if (wasPlayingRef.current) {
      wasPlayingRef.current = false;
      followRef.current = true;
      scrollToRight("smooth");
    }
  }, [playhead]);

  return (
    <main className="lv-live-mini" data-live-midi-frame>
      <div className="lv-live-mini-layout">
      <header className="lv-live-mini-head">
        <Button className="lv-tip-host" variant="ghost" size="sm" aria-label={copy.showMain} onClick={onShowMain ?? onBack}>
          <ArrowLeft aria-hidden="true" size={16} />
          <span className="lv-live-mini-back-text">メイン画面</span>
          <HoverTip placement="top" start>{copy.showMain}</HoverTip>
        </Button>
        <label className="lv-live-mini-device" data-status={status} data-midi-kind={connection.kind}>
          <span className="lv-live-mini-dot" aria-hidden="true" />
          <Piano className="lv-live-mini-device-icon" size={16} aria-hidden="true" />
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
            <span className="lv-live-mini-badge" data-detection-state={detectionState}>{previous ? "直前" : detectionState}</span>
            <div className="lv-live-mini-label-row" aria-live="polite" aria-atomic="true">
              <svg className="lv-live-mini-piano" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M8 5v8M12 5v8M16 5v8M6 13v6M10 13v6M14 13v6M18 13v6" />
              </svg>
              <strong className="lv-live-mini-label" data-waiting={(waiting && !previous) || undefined} data-previous={previous ? "true" : undefined}>
                <ChordName label={previous?.label ?? displayedChord.label} />
              </strong>
            </div>
            {instant.noteNames.length > 0 ? (
              <p className="lv-live-mini-notes">
                {copy.notes}: {instant.noteNames.join(" · ")}
                <span className="lv-live-mini-notes-gap" aria-hidden="true">·</span>
                {copy.bass}: {instant.bass === undefined ? "—" : noteNameFromPitchClass(instant.bass)}
              </p>
            ) : (
              <p className="lv-live-mini-notes" data-testid="live-midi-mini-hint">
                {waiting && !previous ? "鍵盤を弾くと、コード名が出ます。" : "鍵盤から手を離しています。"}
              </p>
            )}
          </>
        )}
      </section>

      <section className="lv-live-mini-foot" aria-label={copy.history} data-empty={history.length === 0 || undefined}>
        <div ref={trailRef} className="lv-live-mini-trail" data-testid="live-midi-mini-trail" data-masked={masked || undefined}>
          {trail.length > 0 ? trail.map((entry, index) => {
            const card = harmony.get(entry.id);
            const newest = index === trail.length - 1;
            const current = index === playhead || (playhead < 0 && newest);
            return (
              <div key={entry.id} className="lv-live-mini-card" data-testid="live-midi-mini-card">
                <button
                  type="button"
                  className="lv-progression-chord lv-live-mini-card-face"
                  data-fn={card?.role || undefined}
                  data-current={current || undefined}
                  data-last={newest || undefined}
                  aria-label={`${entry.label} を鳴らす`}
                  onClick={() => {
                    if (!historyBlock) return;
                    void auditionSavedChord(historyBlock, index, { kind: "capture", id: `live-midi-mini:card:${entry.id}` }, sound).catch(() => undefined);
                  }}
                >
                  {showDegrees && card?.degree ? <small>{displayDegreeLabel(card.degree)}</small> : <small aria-hidden="true">&nbsp;</small>}
                  <b>{displayChordLabel(entry.label)}</b>
                </button>
                <button
                  type="button"
                  className="lv-live-mini-card-remove lv-tip-host"
                  aria-label={`${entry.label} を消す`}
                  onClick={() => removeHistoryEntry(entry.id)}
                >
                  <X aria-hidden="true" size={16} />
                  <HoverTip>{`${entry.label} を消す`}</HoverTip>
                </button>
              </div>
            );
          }) : <span className="lv-live-mini-trail-empty">弾いたコードが、ここに並びます。</span>}
        </div>
        {history.length > 0 ? (
          <>
            <span className="lv-live-mini-count lv-tip-host" data-testid="live-midi-mini-count" aria-label={`${history.length} 個${key === undefined ? "" : ` · キー ${keyTonicName(key)}`}`}>
              <span className="lv-live-mini-count-long"><b>{history.length}</b> 個{key === undefined ? null : <> · キー {keyTonicName(key)}</>}</span>
              <span className="lv-live-mini-count-short" aria-hidden="true"><b>{history.length}</b>{key === undefined ? null : <> · {keyTonicName(key)}</>}</span>
              <HoverTip>{`${history.length} 個${key === undefined ? "" : ` · キー ${keyTonicName(key)}`}`}</HoverTip>
            </span>
            {/* V401-01: three ways to drop chords — one card's ×, the newest chord here, or the whole trail with ↺. */}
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

      <LiveMidiKeyStrip pressed={instant.notes} testId="live-midi-mini-keys" />
      </div>
    </main>
  );
}
