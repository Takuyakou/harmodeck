import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../components/ui";
import { isBassPracticeRecordCompareEnabled } from "../../application/featureFlag";
import { TOTAL_QUOTA_BYTES, type StoredRecordingMetadata } from "../domain/persistence";
import { createPersistentTakeRepository } from "../application/createController";
import type { PersistentRecordingTakeRepository } from "../application/recordingStore";
import { BrowserTakePlayer, type PlaybackHandle, type TakePlayer } from "../application/playback";

/**
 * Manage kept takes (P5.17-03, brief §15/16). Lists retained recordings with
 * only honest facts — never a score — and lets the user play or delete them and
 * see capacity. A missing/corrupt binary shows "Recording unavailable" and stays
 * deletable, so one bad take never breaks the list. Renders nothing when empty
 * (additive) unless `showWhenEmpty` is set for a dedicated management view.
 */

export interface RetainedTakesPanelProps {
  readonly repository?: PersistentRecordingTakeRepository;
  readonly takePlayer?: TakePlayer;
  readonly showWhenEmpty?: boolean;
  readonly enabledOverride?: boolean;
}

const RETAINED_TAKES_COPY = {
  ja: {
    sectionLabel: "保存した録音", heading: "保存した録音（ローカルのみ）", empty: "保存した録音はありません。「録音を残す」を押したものだけがここに残ります。",
    playedBefore: "レビュー前に試聴済み", notPlayedBefore: "レビュー前は未試聴", unavailable: "録音を利用できません。削除は可能です。",
    readFailed: "録音を読み込めませんでした。もう一度お試しください。",
    playing: "停止", play: "再生", confirmDelete: "削除を確定", cancel: "やめる", remove: "削除",
    privacy: "ローカルのみ・クラウド送信なし。残した録音はここで管理できます。機能をOFFにしても保存済みデータは自動削除されません。",
  },
} as const;

const MODE_LABELS: Record<StoredRecordingMetadata["mode"], string> = {
  degree: "度数",
  rhythm: "リズム",
  bassline: "コード進行のベース",
  "root-motion": "ルートの動き",
  "midi-bassline": "MIDI のベースライン",
};

export function RetainedTakesPanel({
  repository,
  takePlayer,
  showWhenEmpty = false,
  enabledOverride,
}: RetainedTakesPanelProps) {
  const enabled = enabledOverride ?? isBassPracticeRecordCompareEnabled();
  const copy = RETAINED_TAKES_COPY.ja;
  const repoRef = useRef<PersistentRecordingTakeRepository>();
  if (!repoRef.current) repoRef.current = repository ?? createPersistentTakeRepository();
  const playerRef = useRef<TakePlayer>(takePlayer ?? new BrowserTakePlayer());
  const activePlaybackRef = useRef<PlaybackHandle | null>(null);
  const playRequest = useRef(0);
  const loadingPlaybackId = useRef<string>();

  const [takes, setTakes] = useState<readonly StoredRecordingMetadata[]>([]);
  const [usedBytes, setUsedBytes] = useState(0);
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(() => new Set());
  const [readFailedId, setReadFailedId] = useState<string>();
  const playAlertId = useId();
  const [confirmingId, setConfirmingId] = useState<string>();
  const [playingId, setPlayingId] = useState<string>();

  const refresh = useCallback(async () => {
    const repo = repoRef.current;
    if (!repo) return;
    setTakes(await repo.listStored());
    setUsedBytes(await repo.usedBytes());
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    void refresh();
    return () => {
      playRequest.current += 1;
      activePlaybackRef.current?.stop();
      activePlaybackRef.current = null;
    };
  }, [enabled, refresh]);

  if (!enabled) return null;
  if (takes.length === 0 && !showWhenEmpty) return null;

  const play = async (id: string) => {
    const repo = repoRef.current;
    if (!repo || unavailableIds.has(id)) return;
    const request = ++playRequest.current;
    setReadFailedId(undefined);
    activePlaybackRef.current?.stop();
    activePlaybackRef.current = null;
    setPlayingId(undefined);
    loadingPlaybackId.current = undefined;
    if (playingId === id) return; // The same button stops the playing take.
    loadingPlaybackId.current = id;
    let take: Awaited<ReturnType<typeof repo.load>>;
    try {
      take = await repo.load(id);
    } catch {
      if (request !== playRequest.current) return;
      loadingPlaybackId.current = undefined;
      setReadFailedId(id);
      return;
    }
    if (request !== playRequest.current) return;
    loadingPlaybackId.current = undefined;
    if (!take) {
      setUnavailableIds((current) => new Set(current).add(id));
      return;
    }
    setPlayingId(id);
    activePlaybackRef.current = playerRef.current.play(take, () => {
      if (request !== playRequest.current) return;
      activePlaybackRef.current = null;
      setPlayingId(undefined);
    });
  };

  const remove = async (id: string) => {
    const repo = repoRef.current;
    if (!repo) return;
    if (id === playingId || id === loadingPlaybackId.current) {
      playRequest.current += 1;
      loadingPlaybackId.current = undefined;
      activePlaybackRef.current?.stop();
      activePlaybackRef.current = null;
      setPlayingId(undefined);
    }
    await repo.remove(id);
    setUnavailableIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setReadFailedId((current) => current === id ? undefined : current);
    setConfirmingId(undefined);
    await refresh();
  };

  return (
    <section aria-label={copy.sectionLabel} data-testid="retained-takes" className="mt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase text-[var(--lv-text-muted)]">{copy.heading}</h3>
        <p data-testid="retained-capacity" className="text-xs text-[var(--lv-text-muted)]">
          {formatMb(usedBytes)} / {formatMb(TOTAL_QUOTA_BYTES)}
        </p>
      </div>
      {takes.length === 0 ? (
        <p data-testid="retained-empty" className="mt-2 text-xs text-[var(--lv-text-secondary)]">
          {copy.empty}
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {takes.map((take, index) => (
            <li key={take.recordingId} data-testid="retained-take" data-recording-id={take.recordingId}
              className="rounded-[var(--lv-radius-sm)] border border-[var(--lv-border)] p-2 text-xs">
              <div className="bass-take-row">
                <div className="bass-take-facts">
                  <span className="font-semibold text-[var(--lv-text)]">{MODE_LABELS[take.mode]}</span>
                  <time dateTime={take.createdAt} className="text-[var(--lv-text-muted)]">{formatDate(take.createdAt)}</time>
                  <span className="text-[var(--lv-text-secondary)]">{(take.durationMs / 1000).toFixed(1)}s · {formatKb(take.byteSize)} · {take.channelMode}</span>
                  <span className="text-[var(--lv-text-secondary)]">{take.playedBackBeforeReview ? copy.playedBefore : copy.notPlayedBefore}</span>
                </div>
                <div className="bass-take-actions">
                  <Button variant="secondary" size="sm" data-testid="retained-take-play" aria-pressed={playingId === take.recordingId}
                    disabled={unavailableIds.has(take.recordingId)}
                    aria-describedby={unavailableIds.has(take.recordingId) || readFailedId === take.recordingId ? `${playAlertId}-${index}` : undefined}
                    onClick={() => void play(take.recordingId)}>
                    {playingId === take.recordingId ? copy.playing : copy.play}
                  </Button>
                  {confirmingId === take.recordingId ? (
                    <>
                      <Button variant="danger" size="sm" data-testid="retained-take-confirm-delete" onClick={() => void remove(take.recordingId)}>
                        {copy.confirmDelete}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmingId(undefined)}>{copy.cancel}</Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="sm" data-testid="retained-take-delete" onClick={() => setConfirmingId(take.recordingId)}>
                      {copy.remove}
                    </Button>
                  )}
                </div>
              </div>
              {unavailableIds.has(take.recordingId) ? (
                <p id={`${playAlertId}-${index}`} role="alert" data-testid="retained-take-unavailable" className="mt-1 text-[var(--lv-text-secondary)]">
                  {copy.unavailable}
                </p>
              ) : readFailedId === take.recordingId ? (
                <p id={`${playAlertId}-${index}`} role="alert" data-testid="retained-take-read-error" className="mt-1 text-[var(--lv-text-secondary)]">
                  {copy.readFailed}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-[var(--lv-text-muted)]">
        {copy.privacy}
      </p>
    </section>
  );
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("ja-JP");
}
