import { usePanelChange } from "../../components/motion/usePanelChange";
import { useSlidingPick } from "../../components/motion/useSlidingPick";
import { isBackgroundKeyBlocked } from "../../components/ui/backgroundKeys";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Clock, Copy, Ellipsis, Pencil, SkipBack } from "lucide-react";
import { FavoriteIcon, PlayIcon, SearchIcon, StopIcon } from "../../components/icons";
import { Button, EmptyState, FavoriteDots, HoverTip, Popover, ResumeBand, ResumeGoButton, Surface, useTransientFlag } from "../../components/ui";
import { TruncText } from "../../components/ui/TruncText";
import { useGlobalBpm } from "../../components/GlobalBpmProvider";
import { ProgressionChordCards } from "../../components/ProgressionChordCards";
import { ProgressionMidiControl } from "../../components/ProgressionMidiControl";
import type { ToastFn } from "../../components/notifications/notificationStore";
import { buildProgressionMidi } from "../../domain/midiExport";
import { formatProgressionText } from "../../domain/progressionText";
import { isProgressionMidiExportEnabled } from "../../midiExport/featureFlag";
import { auditionSavedChord } from "../chordAudition";
import { playbackController, samePlaybackSource, type PlayingSource } from "../../audio/playbackController";
import type { PreviewSound } from "../../audio/chordPreview";
import { beatsPerBar } from "../../domain/midi";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import { displayChordLabel, displayDegreeLabel } from "../../ui/chordText";
import { displayKey } from "../../domain/displayLabels";
import { voicingLoopSourceId, type ProgressionPracticeSourceReference, type VoicingLoopSection, type VoicingLoopVaultCandidate } from "../../domain/progressionVoicingPractice";
import type { LastVoicingPractice } from "../../voicingPractice/lastPractice";
import type { VoicingLoopText } from "../ProgressionVoicingPracticeView";
import { LoopRoll } from "../home/LoopRoll";
import { previewRequestOf } from "../vault/progressionPreviewRequest";
import { playbackKey, restartedFromChord, restartPlayingTimeline, type CommonBpmRestart } from "../vault/commonBpmRestart";
import { BarRangeRoll, JacketArt, ProgressionJacket, type BarRange } from "../../components/progression-menu/ProgressionMenuParts";

/** Keep the first four chords stable in the list; the detail uses the full progression. */
const ROW_CHORDS = 4;

export interface VoicingLoopPickerProps {
  readonly text: VoicingLoopText;
  readonly candidates: readonly VoicingLoopVaultCandidate[];
  readonly sections: readonly VoicingLoopSection[];
  readonly recentReferences: readonly ProgressionPracticeSourceReference[];
  /** The search results (already in the picker's order); empty when nothing matches. */
  readonly results: readonly VoicingLoopVaultCandidate[];
  readonly query: string;
  readonly trimmedQuery: string;
  readonly onQueryChange: (value: string) => void;
  readonly favoriteOf: (candidate: VoicingLoopVaultCandidate) => boolean;
  readonly onToggleFavorite: (candidate: VoicingLoopVaultCandidate) => void;
  readonly favoriteNotice?: string;
  readonly lastPractice?: LastVoicingPractice;
  /** Starts the practice of one progression (the old row's 「練習する」); `bars` is the detail's chosen range. */
  readonly onPractice: (candidate: VoicingLoopVaultCandidate, bars?: BarRange) => void;
  readonly onOpenInVault?: (reference: ProgressionPracticeSourceReference) => void;
  readonly onManageInDeck?: (reference: ProgressionPracticeSourceReference) => void;
  readonly onEnterText: () => void;
  readonly onImportMidi?: () => void;
  readonly onUseSamples?: () => void;
  readonly sound: PreviewSound;
  readonly onPreviewError: (error: unknown) => void;
  readonly showDegrees: boolean;
  readonly onPrepareAudio: () => void;
  /** P26 C9n: the app's toast, for the DAW drag and コードをコピー. */
  readonly setToast?: ToastFn;
}

/**
 * P23-29: the Voicing Loop's progression picker — 「続きから」 (L1), the tool row (L2), the sections (L3),
 * the two columns (L4), the row shape (L5) and the selection rules (L6, L6b, L8, L9).
 */
export function VoicingLoopPicker({
  text, candidates, sections, recentReferences, results, query, trimmedQuery, onQueryChange, favoriteOf, onToggleFavorite,
  favoriteNotice, lastPractice, onPractice, onOpenInVault, onManageInDeck, onEnterText, onImportMidi,
  sound, onPreviewError, showDegrees, onPrepareAudio, setToast, onUseSamples,
}: VoicingLoopPickerProps) {
  const [filter, setFilter] = useState<"all" | "favorites" | "recent">("all");
  const filterTrack = useSlidingPick(filter);
  const filteredPanel = usePanelChange<HTMLDivElement>(filter);
  const [selectedId, setSelectedId] = useState<string>();
  // v5.1: the detail's practice range (bars), for the chosen progression only; a new choice starts at 全体.
  const [barRange, setBarRange] = useState<{ id: string; range: BarRange }>();
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const favoritesFilter = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  // V431s D: the one BPM this picker's ▶ plays at — the header's common BPM. The rows' 「◯ BPM」 stay the
  // songs' own BPM.
  const { bpm: commonBpm } = useGlobalBpm();
  const playback = usePlaybackState();

  const playable = (candidate: VoicingLoopVaultCandidate) => !candidate.unavailableReason;
  const favorites = useMemo(() => candidates.filter(favoriteOf), [candidates, favoriteOf]);
  // The All shelf is deduplicated: a recent favorite sits in its Favorites section there.
  // The explicit Recent filter uses practice history, including those rows.
  const recent = useMemo(() => {
    const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
    return recentReferences.flatMap((reference) => {
      const candidate = byId.get(voicingLoopSourceId(reference));
      return candidate ? [candidate] : [];
    });
  }, [candidates, recentReferences]);
  const favoriteCount = favorites.length;
  const noFavorites = !trimmedQuery && filter === "favorites" && candidates.length > 0 && favoriteCount === 0;
  const toggleFavorite = (candidate: VoicingLoopVaultCandidate) => {
    if (filter === "favorites" && favoriteOf(candidate)) {
      // The focused star's row/preview may disappear, including in search results.
      favoritesFilter.current?.focus({ preventScroll: true });
    }
    onToggleFavorite(candidate);
  };
  const visibleSections = useMemo<readonly VoicingLoopSection[]>(() => {
    if (filter === "all") {
      if (!trimmedQuery) return sections;
      return results.length ? [{ kind: "others", candidates: results }] : [];
    }
    const scope = filter === "favorites" ? favorites : recent;
    const members = new Set(scope.map((candidate) => candidate.id));
    const matches = new Set(results.map((candidate) => candidate.id));
    const filtered = !trimmedQuery ? scope : filter === "recent"
      ? scope.filter((candidate) => matches.has(candidate.id))
      : results.filter((candidate) => members.has(candidate.id));
    return filtered.length ? [{ kind: filter, candidates: filtered }] : [];
  }, [favorites, filter, recent, results, sections, trimmedQuery]);
  const visible = useMemo(() => visibleSections.flatMap((section) => [...section.candidates]), [visibleSections]);
  /** L8: the first playable row means the list's own order (favourites, recent, the rest), not the prop's. */
  const listedCandidates = useMemo(
    () => sections.flatMap((section) => [...section.candidates]),
    [sections],
  );
  const playableVisible = useMemo(() => visible.filter(playable), [visible]);
  const visibleKey = playableVisible.map((candidate) => candidate.id).join("|");
  // Keep the remembered choice separate from the current search result. An
  // empty filter leaves it recoverable, but cannot preview or launch it.
  const selectedPlayable = playableVisible.find((candidate) => candidate.id === selectedId);
  const activeSelectedId = selectedPlayable?.id;
  const selectedRange = barRange && barRange.id === activeSelectedId ? barRange.range : undefined;
  // The recent list has membership but no dates. Only the separate last-practice receipt has a timestamp.
  const selectedPracticeLabel = lastPractice && voicingLoopSourceId(lastPractice.reference) === activeSelectedId
    ? dayLabel(lastPractice.at, text)
    : recent.some((candidate) => candidate.id === activeSelectedId) ? text.recentDayUnknown : text.never;

  /** L1: the 続きから band — only while the last practiced progression still exists and can be practiced. */
  const resumeCandidate = lastPractice
    ? candidates.find((candidate) => candidate.id === voicingLoopSourceId(lastPractice.reference) && playable(candidate))
    : undefined;

  // L8: the first pick is the 続きから progression, else the first playable row of the list.
  useEffect(() => {
    if (selectedId && candidates.some((candidate) => candidate.id === selectedId)) return;
    setSelectedId(resumeCandidate?.id ?? (listedCandidates.length ? listedCandidates : candidates).find(playable)?.id);
  }, [candidates, listedCandidates, resumeCandidate, selectedId]);

  // L6b: when the chosen row leaves the visible list (search or a filter), choose the first playable row.
  useEffect(() => {
    if (!playableVisible.length) return;
    if (playableVisible.some((candidate) => candidate.id === selectedId)) return;
    setSelectedId(playableVisible[0]!.id);
  }, [filter, trimmedQuery, visibleKey, selectedId, playableVisible]);

  // P23-47-fix-4: picking another row stops the 試聴 of the row picked before (the button or Space).
  useEffect(() => {
    const playing = playbackController.getState().source?.id;
    if (playing?.startsWith(PREVIEW_SOURCE_PREFIX) && playing !== `${PREVIEW_SOURCE_PREFIX}${activeSelectedId ?? ""}`) playbackController.stop();
  }, [activeSelectedId]);

  /**
   * V431s D: while this picker's 試聴 plays, a common-BPM change restarts it from the chord it is sounding, at
   * the new BPM, on the same source (the editor does the same). A layout effect, so the restart begins before
   * the new BPM is painted with the old playback's time origin.
   */
  const [bpmRestart, setBpmRestart] = useState<CommonBpmRestart>();
  const previousCommonBpm = useRef(commonBpm);
  useLayoutEffect(() => {
    const previous = previousCommonBpm.current;
    previousCommonBpm.current = commonBpm;
    if (previous === commonBpm) return;
    const playing = playbackController.getState();
    const source = playing.source;
    if (source === undefined || source.kind !== "vault" || !source.id.startsWith(PREVIEW_SOURCE_PREFIX)) return;
    const key = playbackKey(source);
    const candidate = candidates.find((entry) => playbackKey(previewSourceOf(entry)) === key);
    if (!candidate?.block) return;
    const fromChord = bpmRestart !== undefined && bpmRestart.key === key && bpmRestart.startedAt === playing.startedAt
      ? bpmRestart.fromChord
      : 0;
    restartPlayingTimeline(candidate.block, commonBpm, sound, fromChord, setBpmRestart, onPreviewError);
  }, [bpmRestart, candidates, commonBpm, onPreviewError, sound]);

  // Keep the keyboard's place on screen (jsdom has no scrollIntoView).
  useEffect(() => {
    if (selectedId) rowRefs.current.get(selectedId)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  const move = (delta: number) => {
    if (!playableVisible.length) return;
    const current = playableVisible.findIndex((candidate) => candidate.id === selectedId);
    const next = current < 0
      ? (delta > 0 ? 0 : playableVisible.length - 1)
      : Math.max(0, Math.min(playableVisible.length - 1, current + delta));
    setSelectedId(playableVisible[next]!.id);
  };

  // L6: the first press picks the row; pressing the picked row again starts the practice.
  const pickRow = (candidate: VoicingLoopVaultCandidate) => {
    if (!playable(candidate)) return;
    if (selectedId === candidate.id) onPractice(candidate);
    else setSelectedId(candidate.id);
  };

  const playRow = (candidate: VoicingLoopVaultCandidate) => {
    if (!candidate.block || !playable(candidate)) return;
    setSelectedId(candidate.id);
    void playbackController.toggle(previewSourceOf(candidate), previewRequestOf(candidate.block, commonBpm, sound)).catch(onPreviewError);
  };
  const resetConditions = () => {
    setFilter("all");
    onQueryChange("");
    searchField.current?.focus({ preventScroll: true });
  };

  // L9: Space and Enter belong to the search box while it has the keyboard.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isBackgroundKeyBlocked(event)) return;
      const target = event.target;
      // L9: the search box keeps Space and Enter; a focused control keeps its own Enter/Space.
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable], [role='dialog'], button, a[href], summary, [role='button'], [role='radio']")) return;
      if (event.key === "Enter") {
        event.preventDefault();
        if (selectedPlayable) onPractice(selectedPlayable, practiceBars(selectedPlayable, selectedRange));
        return;
      }
      if (event.key === " " && selectedPlayable?.block) {
        event.preventDefault();
        void playbackController.toggle(previewSourceOf(selectedPlayable), previewRequestOf(selectedPlayable.block, commonBpm, sound)).catch(onPreviewError);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        move(event.key === "ArrowDown" ? 1 : -1);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  const filterButton = (kind: "all" | "favorites" | "recent", label: string, count: number) => (
    <button key={kind} type="button" role="radio" aria-checked={filter === kind} data-testid={`voicing-loop-filter-${kind}`}
      ref={kind === "favorites" ? favoritesFilter : undefined}
      className={`lv-vl-filter${filter === kind ? " is-on" : ""}`}
      onClick={() => setFilter(kind)}>
      {kind === "favorites" ? <FavoriteIcon aria-hidden="true" size={16} className="shrink-0" /> : null}
      {label}<span className="lv-vl-filter-count">{count}</span>
    </button>
  );
  const sectionLabels: Record<VoicingLoopSection["kind"], string> = {
    favorites: text.favorites, recent: text.recent, others: text.others,
  };

  return (
    <div className="lv-pm-screen lv-pm-vl-screen flex h-full min-h-0 min-w-0 flex-col gap-2" data-testid="voicing-loop-workspace" onPointerDownCapture={onPrepareAudio}>
      {/* P23-29: the screen is still named 「練習する進行」 for the outline and the screen readers (the mock's
          tool row has no visible title). */}
      <h2 className="sr-only">{text.chooseProgression}</h2>
      {resumeCandidate ? (
        <ResumeBand screen="vl" testId="voicing-loop-resume" label={text.resumeTitle}
          art={<JacketArt seed={resumeCandidate.sourceReference.blockId} />}
          title={resumeCandidate.title}
          tags={resumeTags(resumeCandidate, text)}
          when={lastPractice ? dayLabel(lastPractice.at, text) : undefined}>
          <ResumeGoButton label={text.resumeGo} data-testid="voicing-loop-resume-go" onClick={() => onPractice(resumeCandidate)} />
        </ResumeBand>
      ) : null}

      <Surface className="lv-vl-picker-tools flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2" data-testid="voicing-loop-picker-tools">
        <div ref={filterTrack} className="inline-flex shrink-0 items-center gap-1 hd-track lv-motion-pick" role="radiogroup" aria-label={text.filterLabel} data-testid="voicing-loop-filters">
          {filterButton("all", text.filterAll, candidates.length)}
          {filterButton("favorites", text.filterFavorites, favoriteCount)}
          {filterButton("recent", text.filterRecent, recent.length)}
        </div>
        <div className="lv-vl-picker-search-frame relative min-w-[220px] flex-1">
          <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lv-text-muted)]" size={16} />
          <label className="sr-only" htmlFor="voicing-loop-progression-search">{text.search}</label>
          <input
            ref={searchField}
            id="voicing-loop-progression-search"
            className="lv-field-control lv-vl-picker-search w-full min-w-0 pl-9 pr-3 text-sm"
            type="search"
            autoComplete="off"
            value={query}
            placeholder={text.searchPlaceholder}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
        {candidates.length > 0 ? <Button variant="secondary" className="lv-vl-quick-text" data-testid="voicing-loop-quick-text"
          onClick={onEnterText}>{text.enterTextShort}</Button> : null}
        {filter !== "all" || query !== "" ? <Button variant="neutral" className="lv-vl-filter-reset" data-testid="voicing-loop-filter-reset"
          onClick={resetConditions}>条件をリセット</Button> : null}
      </Surface>

      <div className={`${candidates.length ? "lv-vl-picker-grid lv-pm lv-pm-vl " : ""}grid min-h-0 min-w-0 flex-1 gap-2`}>
        <Surface className="lv-vl-picker-list flex min-h-0 min-w-0 flex-col overflow-hidden p-0" data-testid="voicing-loop-progression-list">
          <div ref={filteredPanel} className="min-h-0 min-w-0 flex-1 overflow-y-auto px-2 py-2" tabIndex={0} aria-label={text.chooseProgression}>
            {favoriteCount === 0 && candidates.length && !noFavorites ? (
              <p className="mb-2 flex items-center gap-1 text-xs text-[var(--lv-text-muted)]" data-testid="voicing-loop-favorite-hint">
                <FavoriteIcon aria-hidden="true" size={16} className="shrink-0" />
                <span>{text.favoriteHint}</span>
              </p>
            ) : null}
            {favoriteNotice ? (
              <p className="mb-2 text-xs text-[var(--lv-warning)]" role="status" data-testid="voicing-loop-favorite-notice">{favoriteNotice}</p>
            ) : null}
            {!visible.length && (trimmedQuery || (filter === "recent" && candidates.length > 0)) ? (
              <p className="px-1 py-3 text-sm text-[var(--lv-text-secondary)]" role="status">{text.noMatches}</p>
            ) : null}
            {!trimmedQuery && !visible.length && (filter !== "recent" || candidates.length === 0) ? (
              <EmptyState
                className="mt-2"
                title={noFavorites ? text.noFavorites : text.noSaved}
                description={noFavorites ? text.noFavoritesBody : text.noSavedBody}
                action={noFavorites ? undefined : <div className="flex flex-wrap justify-center gap-2">
                  {onImportMidi ? <Button variant="secondary" onClick={onImportMidi}>{text.importMidi}</Button> : null}
                  <Button variant="secondary" onClick={onEnterText}>{text.enterTextShort}</Button>
                  {candidates.length === 0 && onUseSamples ? <Button variant="primary" onClick={onUseSamples}
                    data-testid="voicing-loop-use-samples" aria-description="サンプル進行を3件 Deck に追加します">サンプルを使う</Button> : null}
                </div>}
              />
            ) : null}
            {visibleSections.map((section) => (
              <section key={section.kind} className="mb-2 min-w-0" data-testid={trimmedQuery ? "voicing-loop-section-results" : `voicing-loop-section-${section.kind}`}>
                {trimmedQuery ? (
                  <div className="flex min-w-0 items-baseline gap-2 px-1">
                    <h3 className="lv-vl-picker-title">{text.results}</h3>
                    <span className="shrink-0 text-xs text-[var(--lv-text-muted)]">{section.candidates.length}</span>
                  </div>
                ) : (
                  <div className="flex min-w-0 items-baseline gap-2 px-1">
                    <h3 className="lv-vl-picker-title">{sectionLabels[section.kind]}</h3>
                    <span className="shrink-0 text-xs text-[var(--lv-text-muted)]">{section.candidates.length}</span>
                  </div>
                )}
                <div className="lv-vl-track-list mt-1 grid min-w-0 gap-1" role="list"
                  aria-label={trimmedQuery ? text.results : sectionLabels[section.kind]}>
                  {section.candidates.map((candidate) => (
                    <PickerRow key={candidate.id} candidate={candidate} selected={candidate.id === selectedId}
                      favorite={favoriteOf(candidate)} text={text}
                      day={dayOf(candidate, lastPractice, text)} showDegrees={showDegrees}
                      playing={playback.status !== "idle" && samePlaybackSource(playback.source, previewSourceOf(candidate))}
                      refCallback={(element) => { if (element) rowRefs.current.set(candidate.id, element); else rowRefs.current.delete(candidate.id); }}
                      onPick={() => pickRow(candidate)} onPlay={() => playRow(candidate)}
                      onOpen={onOpenInVault ? () => onOpenInVault(candidate.sourceReference) : undefined}
                      onManage={onManageInDeck ? () => onManageInDeck(candidate.sourceReference) : undefined}
                      onPractice={!candidate.unavailableReason ? () => onPractice(candidate) : undefined}
                      onToggleFavorite={() => toggleFavorite(candidate)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </Surface>

        {/* L8: with no progression at all the old まだ進行がありません screen stays, and the right column is not drawn. */}
        {candidates.length ? (
          <Surface className="lv-vl-picker-preview flex min-h-0 min-w-0 flex-col self-start max-h-full overflow-y-auto p-0" data-testid="voicing-loop-preview" aria-label={text.pickHint}>
            {selectedPlayable ? (
              <PickerPreview candidate={selectedPlayable} text={text} showDegrees={showDegrees}
                bpm={commonBpm} restart={bpmRestart}
                favorite={favoriteOf(selectedPlayable)} practicedLabel={selectedPracticeLabel}
                sound={sound} onPreviewError={onPreviewError} onPractice={() => onPractice(selectedPlayable, practiceBars(selectedPlayable, selectedRange))}
                range={selectedRange} onRangeChange={(range) => setBarRange(range ? { id: selectedPlayable.id, range } : undefined)}
                onOpenInVault={onOpenInVault ? () => onOpenInVault(selectedPlayable.sourceReference) : undefined}
                onToggleFavorite={() => toggleFavorite(selectedPlayable)} setToast={setToast} />
            ) : (
              <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1 p-6 text-center">
                <p className="text-sm font-semibold text-[var(--lv-text)]" data-testid="voicing-loop-preview-empty">{text.pickHint}</p>
                <p className="text-xs text-[var(--lv-text-secondary)]">{text.pickHintBody}</p>
              </div>
            )}
          </Surface>
        ) : null}
      </div>
    </div>
  );
}

/** One progression in the list (L5): ♥, title and the one-line facts, the role-coloured chord chips, the day. */
function PickerRow({
  candidate, selected, favorite, text, day, showDegrees, playing, refCallback, onPick, onPlay, onOpen, onManage, onPractice, onToggleFavorite,
}: {
  readonly candidate: VoicingLoopVaultCandidate;
  readonly selected: boolean;
  readonly favorite: boolean;
  readonly text: VoicingLoopText;
  readonly day: string;
  readonly showDegrees: boolean;
  readonly playing: boolean;
  readonly onPlay: () => void;
  readonly onOpen?: () => void;
  readonly onManage?: () => void;
  readonly onPractice?: () => void;
  readonly refCallback: (element: HTMLElement | null) => void;
  readonly onPick: () => void;
  readonly onToggleFavorite: () => void;
}) {
  const unavailable = candidate.unavailableReason ? unavailableLine(candidate.unavailableReason, text) : undefined;
  const [favPop, triggerFavPop, clearFavPop] = useTransientFlag(300);
  const [more, setMore] = useState(false);
  const moreFirst = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (more) moreFirst.current?.focus({ preventScroll: true });
  }, [more]);
  const chords = candidate.chordLabels;
  const shown = chords.slice(0, 8);
  const compactRemainder = Math.max(0, chords.length - ROW_CHORDS);
  return (
    <div
      ref={refCallback}
      data-testid="voicing-loop-progression-row"
      data-selected={selected || undefined}
      data-unavailable={unavailable ? true : undefined}
      data-favorite={favorite}
      aria-current={selected ? "true" : undefined}
      aria-disabled={unavailable ? true : undefined}
      tabIndex={-1}
      role="listitem"
      className={`lv-vl-picker-row lv-pm-row${selected ? " is-selected" : ""}${unavailable ? " is-off" : ""}`}
      onClick={onPick}
    >
      <button type="button" data-testid="voicing-loop-favorite" aria-pressed={favorite}
        aria-label={favorite ? text.favoriteRemove : text.favoriteAdd}
        data-pop={favPop ? "true" : undefined}
        className={`lv-vl-row-heart lv-fav-btn${favorite ? " is-on" : ""}`}
        onClick={(event) => { event.stopPropagation(); if (!favorite) triggerFavPop(); else clearFavPop(); onToggleFavorite(); }}>
        <FavoriteIcon aria-hidden="true" size={16} fill={favorite ? "currentColor" : "none"} />
        <FavoriteDots />
      </button>
      {/* v5.1: the progression's jacket (the same one in Deck and Chord Dojo) carries the row's 試聴. */}
      <ProgressionJacket seed={candidate.sourceReference.blockId} playing={playing}>
        <button type="button" data-testid="voicing-loop-row-play" className="lv-vl-row-play lv-vault-play-button lv-pm-listen"
          disabled={!candidate.block || Boolean(unavailable)} aria-pressed={playing}
          aria-label={playing ? "この進行を止める" : "この進行を試聴"}
          onClick={event => { event.stopPropagation(); onPlay(); }}>
          {playing ? <StopIcon aria-hidden="true" size={16} /> : <PlayIcon aria-hidden="true" size={16} />}
        </button>
      </ProgressionJacket>
      <div className="lv-vl-row-choice min-w-0 flex-1" data-testid="voicing-loop-progression-choice">
        <p className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate text-sm font-semibold text-[var(--lv-text)]">{candidate.title}</span>
        </p>
        <p className="lv-vl-row-facts flex min-w-0 items-center gap-1 truncate text-xs text-[var(--lv-text-secondary)]">
          {rowFacts(candidate, text).map((node, index) => (
            <Fragment key={index}>
              {index ? <span aria-hidden="true" className="lv-vl-sep">・</span> : null}
              {node}
            </Fragment>
          ))}
        </p>
        {unavailable ? (
          <p className="lv-vl-row-reason truncate text-xs text-[var(--lv-warning)]" data-testid="voicing-loop-progression-reason">{unavailable}</p>
        ) : (
          <div className="lv-vl-row-chords flex min-w-0 items-center gap-1 overflow-hidden" role="img"
            data-testid="voicing-loop-progression-chords"
            data-compact-chord-summary={compactRemainder > 0 || undefined}
            aria-label={chords.map(displayChordLabel).join(" → ")}>
            {shown.map((label, index) => {
              const role = candidate.chordRoles?.[index] ?? "";
              const degree = showDegrees ? candidate.chordDegrees?.[index] : undefined;
              return (
                <span key={`${label}-${index}`} className="lv-vl-row-chord" data-fn={role || undefined}
                  data-beyond-compact={index >= ROW_CHORDS || undefined}>
                  {degree ? <small>{displayDegreeLabel(degree)}</small> : null}
                  <span>{displayChordLabel(label)}</span>
                </span>
              );
            })}
            {chords.length > shown.length ? <span className="lv-vl-row-more" data-wide-remainder>…</span> : null}
            {compactRemainder > 0 ? (
              <span className="lv-vl-row-more lv-vl-row-more-compact" aria-hidden="true">{text.moreChords(compactRemainder)}</span>
            ) : null}
          </div>
        )}
      </div>
      <div className="lv-vl-row-actions" onClick={event => event.stopPropagation()}>
        {onOpen ? <button type="button" className="lv-vl-row-action" aria-label="開いて編集"
          data-testid="voicing-loop-row-edit" onClick={onOpen}><Pencil aria-hidden="true" size={16} /></button> : null}
        {onManage || onPractice ? (
          <Popover label="進行の操作" className="lv-vl-row-more-menu" topLayer open={more} onOpenChange={setMore}
            trigger={trigger => <button type="button" className="lv-vl-row-action" aria-label="進行の操作"
              data-testid="voicing-loop-row-more" {...trigger}><Ellipsis aria-hidden="true" size={16} /></button>}>
            {onPractice ? <Button ref={moreFirst} variant="secondary" onClick={() => { setMore(false); onPractice(); }}>{text.practiceThis}</Button> : null}
            {onManage ? <Button ref={onPractice ? undefined : moreFirst} variant="secondary" data-testid="voicing-loop-row-manage-deck" onClick={() => { setMore(false); onManage(); }}>
              Deck で移動・削除
            </Button> : null}
          </Popover>
        ) : null}
      </div>
      <span className="lv-vl-row-day shrink-0 text-xs text-[var(--lv-text-muted)]" data-testid="voicing-loop-progression-day">{day}</span>
    </div>
  );
}

/** L7: the chosen progression's contents on the right (Vault's right column, for this screen). */
function PickerPreview({
  candidate, text, showDegrees, bpm, restart, favorite, practicedLabel, sound, onPreviewError, onPractice, onOpenInVault, onToggleFavorite, setToast,
  range, onRangeChange,
}: {
  /** v5.1: the bars to practice (undefined = 全体). */
  readonly range?: BarRange;
  readonly onRangeChange: (range: BarRange | undefined) => void;
  readonly candidate: VoicingLoopVaultCandidate;
  readonly text: VoicingLoopText;
  readonly showDegrees: boolean;
  /** V431s D: the screen's one BPM — the header's common BPM — for the ▶ and for the roll's line. */
  readonly bpm: number;
  /** V431s D: the playback a common-BPM change restarted, and the chord head it began at. */
  readonly restart?: CommonBpmRestart;
  readonly favorite: boolean;
  readonly practicedLabel: string;
  readonly sound: PreviewSound;
  readonly onPreviewError: (error: unknown) => void;
  readonly onPractice: () => void;
  readonly onOpenInVault?: () => void;
  readonly onToggleFavorite: () => void;
  readonly setToast?: ToastFn;
}) {
  const source = previewSourceOf(candidate);
  const playback = usePlaybackState();
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  const fromChord = restartedFromChord(restart, source, playback.status === "idle" ? undefined : playback.startedAt);
  const [favPop, triggerFavPop, clearFavPop] = useTransientFlag(300);
  useEffect(() => { clearFavPop(); }, [candidate.id, clearFavPop]);
  const block = candidate.block;
  const chords = candidate.chordLabels;
  const previewCards = chords.map((label, index) => ({
    key: `${label}-${index}`,
    label,
    degree: showDegrees ? candidate.chordDegrees?.[index] : undefined,
    fn: candidate.chordRoles?.[index] || undefined,
    disabled: !block,
  }));
  const audition = (index: number) => {
    if (block) void auditionSavedChord(block, index, { kind: "vault", id: `voicing-loop-card:${candidate.id}:${index}` }, sound).catch(onPreviewError);
  };
  const cardLabel = (label: string) => `${displayChordLabel(label)} ${text.auditionAll}`;
  const chips = [
    candidate.key ? displayChordLabel(displayKey(candidate.key) || "") : undefined,
    // The song's own BPM stays the row's fact; the sound and the picture follow the common BPM (`bpm`).
    candidate.bpm === undefined ? text.noBpmLabel : `${candidate.bpm} BPM`,
    candidate.lengthBars === undefined ? undefined : text.barsCount(candidate.lengthBars),
    text.codeCount(chords.length),
  ].filter(Boolean) as string[];
  const saved = candidate.savedVoiceCount ?? 0;
  const total = candidate.chordCount ?? chords.length;
  const usable = [
    candidate.hasSourceMidi === false ? undefined : text.sourceMidiLabel,
    `${text.savedVoicesLabel} ${saved}/${total}`,
    text.generatedLabel,
  ].filter(Boolean).join(" ・ ");
  const savedOn = candidate.capturedAt ? formatMonthDay(candidate.capturedAt) : undefined;
  // v5.1: 再生 and 先頭から play the chosen bars only (the saved progression itself is left whole).
  const heard = block && range ? rangeBlock(block, range) : block;
  const toggle = () => {
    if (!heard) return;
    void playbackController.toggle(source, previewRequestOf(heard, bpm, sound)).catch(onPreviewError);
  };
  // P26 C9n: the Vault's right column's DAW drag and copy, on this pane too.
  const toast = setToast ?? (() => {});
  const [copied, triggerCopied] = useTransientFlag(1600);
  const [midiExportEnabled] = useState(isProgressionMidiExportEnabled);
  const midiExport = useMemo(() => {
    if (!midiExportEnabled || !block) return undefined;
    try {
      return { result: buildProgressionMidi(block, { ideaBpm: candidate.bpm }) };
    } catch {
      return { disabledReason: "この進行はMIDIに書き出せません。" };
    }
  }, [midiExportEnabled, block, candidate.bpm]);
  const copy = async (): Promise<boolean> => {
    if (!block || !navigator.clipboard?.writeText) {
      toast("進行をコピーできませんでした。");
      return false;
    }
    try {
      await navigator.clipboard.writeText(formatProgressionText(block.chords));
      toast("進行をコピーしました。");
      return true;
    } catch {
      toast("進行をコピーできませんでした。");
      return false;
    }
  };
  return (
    <>
      <div className="lv-vl-picker-preview-heading flex min-w-0 items-center gap-3 px-3 pt-3">
        <div className="lv-vl-picker-album" aria-hidden="true">
          <span className="lv-vl-picker-disc" />
          <span className="lv-vl-picker-jacket">
            <JacketArt seed={candidate.sourceReference.blockId} />
          </span>
        </div>
        <TruncText as="h2" className="min-w-0 flex-1 truncate text-xl font-bold text-[var(--lv-text)]"
          data-testid="voicing-loop-preview-title" text={candidate.title} />
        <button type="button" data-testid="voicing-loop-preview-favorite" aria-pressed={favorite}
          aria-label={favorite ? text.favoriteRemove : text.favoriteAdd}
          data-pop={favPop ? "true" : undefined}
          className={`lv-vl-row-heart lv-fav-btn lv-tip-host${favorite ? " is-on" : ""}`}
          onClick={() => { if (!favorite) triggerFavPop(); else clearFavPop(); onToggleFavorite(); }}>
          <FavoriteIcon aria-hidden="true" size={16} fill={favorite ? "currentColor" : "none"} />
          <FavoriteDots />
          {/* V411-02 §4-1: the same words the list's hearts carry, now as the shared chip. */}
          <HoverTip placement="bottom" end>{favorite ? text.favoriteRemove : text.favoriteAdd}</HoverTip>
        </button>
      </div>
      <p className="flex min-w-0 flex-wrap gap-1 px-3 pt-1.5" data-testid="voicing-loop-preview-chips">
        {chips.map((chip) => <span key={chip} className="lv-vl-preview-chip">{chip}</span>)}
      </p>
      <p className="lv-vl-practice-stamp px-3 pt-1.5">
        <Clock size={16} aria-hidden="true" /><span>{text.lastPracticed}</span><strong data-testid="voicing-loop-preview-last">{practicedLabel}</strong>
        {/* v5.1: the practice range on the stamp's free right side (no new row), chosen on the ruler under the roll. */}
        {block ? (
          <span className="lv-pm-range-head" data-testid="voicing-loop-range-pick">
            <span className="lv-pm-eyebrow">練習範囲</span>
            <span className="lv-pm-range-text" data-testid="voicing-loop-range-text">{range ? `${range.start}〜${range.end} 小節` : "全体"}</span>
            {range ? <button type="button" className="lv-pm-range-all" data-testid="voicing-loop-range-all"
              aria-label="練習範囲を全体に戻す" onClick={() => onRangeChange(undefined)}>全体</button> : null}
          </span>
        ) : null}
      </p>
      <div className="min-w-0 px-3 pt-2">
        <ProgressionChordCards cards={previewCards.slice(0, ROW_CHORDS)} ariaLabel={cardLabel} onAudition={audition}
          testId="voicing-loop-preview-chords" cardTestId="voicing-loop-preview-chord" />
        {previewCards.length > ROW_CHORDS ? (
          <details className="lv-vl-full-chords" key={candidate.id}>
            <summary>全 {previewCards.length} コードを見る</summary>
            <ProgressionChordCards cards={previewCards.slice(ROW_CHORDS)} ariaLabel={cardLabel}
              onAudition={(index) => audition(index + ROW_CHORDS)} testId="voicing-loop-preview-more-chords"
              cardTestId="voicing-loop-preview-more-chord" />
          </details>
        ) : null}
      </div>
      <div className="min-w-0 px-3 pt-2" data-testid="voicing-loop-preview-roll">
        {block ? (
          <BarRangeRoll first={barsOf(block).first} bars={barsOf(block).count} range={range}
            chordsOfBar={(bar) => block.chords.filter((chord) => chord.bar === bar).map((chord) => chord.chord.label)}
            onChange={onRangeChange} label="練習する小節（ドラッグで範囲）" testId="voicing-loop-range-roll" />
        ) : null}
        {block
          ? <LoopRoll block={block} limit={Math.min(8, block.chords.length)} source={source} current={-1}
            bpm={bpm} fromChord={fromChord} beatsPerBar={beatsPerBar(block.timeSignature)} />
          : null}
      </div>
      {/* P26 C12k: the same 再生 button as the Vault's right column, under the roll. */}
      <div className="lv-vault-preview-play lv-vault-preview-transport min-w-0 px-3 pt-2">
        <div className="lv-vault-preview-play-pair">
        <button type="button" className="lv-vault-preview-play-button" data-testid="voicing-loop-preview-audition" disabled={!block}
          aria-pressed={playing} aria-label={playing ? "この進行を停止" : "この進行を再生"} onClick={toggle}>
          {playing ? <StopIcon aria-hidden="true" size={16} className="lv-vault-play-icon" /> : <PlayIcon aria-hidden="true" size={16} className="lv-vault-play-icon" />}
          <span>{playing ? "停止" : "再生"}</span>
        </button>
        <button type="button" className="lv-vault-preview-play-button" data-testid="voicing-loop-preview-restart"
          disabled={!block} aria-label="先頭から再生"
          onClick={() => { if (heard) void playbackController.play(source, previewRequestOf(heard, bpm, sound)).catch(onPreviewError); }}>
          <SkipBack aria-hidden="true" size={16} className="lv-vault-play-icon" /><span>先頭から</span>
        </button>
        </div>
      </div>
      <dl className="lv-vl-preview-facts grid min-w-0 gap-x-2 px-3 pt-2 text-xs" data-testid="voicing-loop-preview-facts">
        <div className="lv-vl-preview-fact">
          <dt>{text.usableVoices}</dt><dd data-testid="voicing-loop-preview-usable">{usable}</dd>
        </div>
        <div className="lv-vl-preview-fact">
          <dt>{text.savedOn}</dt><dd>{savedOn ?? "—"}</dd>
        </div>
      </dl>
      <div className="lv-vl-preview-actions">
        <Button variant="primary" className="lv-vl-preview-practice" data-testid="voicing-loop-preview-practice" onClick={onPractice}>
          {range ? `${range.start}〜${range.end} 小節を練習する` : text.practiceThis}
        </Button>
        {midiExport ? <ProgressionMidiControl label="MIDI を DAW へドラッグ" ariaLabel="MIDI を DAW へドラッグ。クリックでこのコード進行をMIDIとして保存" progressionName={candidate.title} result={midiExport.result} setToast={toast} /> : null}
        <div className="lv-vault-preview-two">
          {onOpenInVault ? <Button variant="neutral" data-testid="voicing-loop-preview-open" onClick={onOpenInVault}><Pencil aria-hidden="true" size={16} />開いて編集</Button> : null}
          <Button variant="neutral" data-copied={copied ? "true" : undefined} onClick={() => { void copy().then((ok) => { if (ok !== false) triggerCopied(); }); }} disabled={!block}>
            <span className="lv-copy-icon" aria-hidden="true">{copied ? <Check className="lv-copy-icon-ok" size={16} /> : <Copy size={16} />}</span>
            コードをコピー
          </Button>
        </div>
      </div>
    </>
  );
}

const PREVIEW_SOURCE_PREFIX = "voicing-loop-preview:";

function previewSourceOf(candidate: VoicingLoopVaultCandidate): PlayingSource {
  return { kind: "vault", id: `${PREVIEW_SOURCE_PREFIX}${candidate.id}` };
}

/** L5: the row's one line of facts — 「{キー} ・ {BPM} ・ {n} 小節」. */
function rowFacts(candidate: VoicingLoopVaultCandidate, text: VoicingLoopText): ReactNode[] {
  const provisional = candidate.tempoOrigin === "SMF_DEFAULT" || candidate.tempoOrigin === "PRACTICE_INITIAL";
  return [
    candidate.key ? <span key="key">{displayChordLabel(displayKey(candidate.key) || "")}</span> : null,
    candidate.bpm === undefined
      ? <span key="bpm">{text.noBpmLabel}</span>
      : <span key="bpm" data-tempo-origin={candidate.tempoOrigin ?? "SAVED_BPM"}
        className={provisional ? "text-[var(--lv-text-muted)]" : undefined}>{candidate.bpm} BPM</span>,
    candidate.lengthBars === undefined ? null : <span key="bars">{text.barsCount(candidate.lengthBars)}</span>,
  ].filter((node) => node !== null) as ReactNode[];
}

/** The day the progression was last practiced (only the one record the app keeps), or 「—」. */
function dayOf(candidate: VoicingLoopVaultCandidate, lastPractice: LastVoicingPractice | undefined, text: VoicingLoopText): string {
  if (!lastPractice) return "—";
  const reference = candidate.sourceReference;
  if (lastPractice.reference.ideaId !== reference.ideaId || lastPractice.reference.blockId !== reference.blockId) return "—";
  return dayLabel(lastPractice.at, text);
}

function resumeTags(candidate: VoicingLoopVaultCandidate, text: VoicingLoopText): string[] {
  return [
    candidate.key ? displayChordLabel(displayKey(candidate.key) || "") : undefined,
    candidate.lengthBars === undefined ? undefined : text.barsCount(candidate.lengthBars),
  ].filter((fact): fact is string => Boolean(fact));
}

/** 「きょう」「きのう」「n 日前」「先週」「M/D」 from an ISO instant (the local calendar). */
function dayLabel(at: string | undefined, text: VoicingLoopText): string {
  if (!at) return text.never;
  const then = new Date(at);
  if (Number.isNaN(then.getTime())) return text.never;
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(then)) / 86_400_000);
  if (days <= 0) return "きょう";
  if (days === 1) return "きのう";
  if (days < 7) return `${days} 日前`;
  if (days < 14) return "先週";
  return formatMonthDay(at);
}

function formatMonthDay(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "—" : `${date.getMonth() + 1}/${date.getDate()}`;
}

/** The short reason of an unavailable row (the full sentence stays in the tooltip). */
function unavailableLine(reason: NonNullable<VoicingLoopVaultCandidate["unavailableReason"]>, text: VoicingLoopText): string {
  if (reason === "practice-capacity") return text.unavailableCapacity;
  return (unavailableTitle(reason)).split("。")[0] + "。";
}

/** The full reason (the row's tooltip keeps the whole sentence, e.g. the 256-chord limit). */
function unavailableTitle(reason: NonNullable<VoicingLoopVaultCandidate["unavailableReason"]>): string {
  const ja: Partial<Record<NonNullable<VoicingLoopVaultCandidate["unavailableReason"]>, string>> = {
    "practice-capacity": "練習グループ数が256を超えています。Deckの保存データは保持されます。",
    "resource-budget": "再生時間・拍数・イベント数の安全上限を超えています。Deckの保存データは保持されます。",
    "unsupported-meter": "この拍子はVoicing Loopで練習できません。",
    "invalid-bpm": "BPMが対応範囲外です。",
    "invalid-key": "キー情報を練習用に解釈できません。",
    "empty-progression": "練習できるコードがありません。",
    "invalid-selection": "この練習の形では開けません。",
    "invalid-reference": "Deckの進行が見つかりません。",
    "source-unavailable": "元の MIDI がありません。",
  };
  return ja[reason] ?? "この進行は練習できません。";
}

/** The bar numbers a saved progression covers: its first chord's bar and the bar count. */
function barsOf(block: NonNullable<VoicingLoopVaultCandidate["block"]>): { first: number; count: number } {
  const bars = block.chords.map((chord) => chord.bar);
  const first = bars.length ? Math.min(...bars) : 1;
  const last = bars.length ? Math.max(...bars) : 1;
  return { first, count: Math.max(block.lengthBars ?? 0, last - first + 1) };
}

/** The chosen bars counted from 1 at the progression's first bar, as the practice counts them. */
function practiceBars(candidate: VoicingLoopVaultCandidate, range: BarRange | undefined): BarRange | undefined {
  if (!range || !candidate.block) return undefined;
  const { first } = barsOf(candidate.block);
  return { start: range.start - first + 1, end: range.end - first + 1 };
}

/** A copy of the block with only the chords in `range`, moved so the range's first bar is bar 1. */
function rangeBlock(block: NonNullable<VoicingLoopVaultCandidate["block"]>, range: BarRange): NonNullable<VoicingLoopVaultCandidate["block"]> {
  const shift = range.start - 1;
  return {
    ...block,
    chords: block.chords.filter((chord) => chord.bar >= range.start && chord.bar <= range.end).map((chord) => ({ ...chord, bar: chord.bar - shift })),
    lengthBars: undefined,
    sourceStartBeat: undefined,
    sourceEndBeat: undefined,
  };
}
