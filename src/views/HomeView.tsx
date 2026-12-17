import { BookOpen, ChevronDown, PanelsTopLeft, Piano, Play, RefreshCw } from "lucide-react";
import { displayChordLabel, displayDegreeLabel } from "../ui/chordText";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  playbackController,
  samePlaybackSource,
  type PlayingSource,
} from "../audio/playbackController";
import type { PreviewSound } from "../audio/chordPreview";
import {
  BassPracticeIcon,
  ChordDojoIcon,
  ChevronLeftIcon,
  FavoriteIcon,
  ImportIcon,
  PlayFilledIcon,
  StopFilledIcon,
  VoicingLoopIcon,
} from "../components/icons";
import { useNotify } from "../components/notifications";
import { usePreviewSound } from "../components/PreviewSoundProvider";
import { useGlobalBpm } from "../components/GlobalBpmProvider";
import { FirstCaptureGuide } from "../components/FirstCaptureGuide";
import { ChordName } from "../components/ChordName";
import { Modal } from "../components/Modal";
import { ProgressionMidiControl } from "../components/ProgressionMidiControl";
import { Button, IconButton, SegmentedControl, HoverTip } from "../components/ui";
import { displayKey } from "../domain/displayLabels";
import { degreeOf } from "../domain/harmony/degrees";
import { progressionFunctions } from "../domain/harmony/chordFunction";
import { beatsPerBar } from "../domain/midi";
import { buildProgressionMidi } from "../domain/midiExport";
import { buildSampleProgression, SAMPLE_PROGRESSIONS, SAMPLE_PROGRESSION_TAG } from "../domain/sampleProgressions";
import type { SavedProgressionBlock, SongIdea } from "../domain/types";
import { resolveTimelineVoicings } from "../domain/voicing";
import type { PracticeFileV2 } from "../features/bass-practice/infra/repository/practiceRepository";
import { usePlaybackState } from "../hooks/usePlaybackState";
import { isProgressionMidiExportEnabled } from "../midiExport/featureFlag";
import type { BassPracticeMode, PracticeKind } from "./home/practiceActivity";
import type { PracticeWeekKind } from "./home/practiceWeek";
import type { DojoRecentEntry } from "./chord-dojo/dojoRecent";
import { timelineIndexAt, useTimelinePlayhead } from "./home/timelinePlayhead";
import { keyCellOf } from "./vault/vaultShape";
import { useTodayLoopTransport } from "./home/useTodayLoopTransport";
import { transposeTodayLoop } from "./home/todayLoopTransposition";
import { keyCatalogForMode } from "../domain/practiceTransposition/keyCatalog";
import { readMaster251Prefs } from "../domain/master251/loopPrefs";
import { homeMasterResume, type HomeMasterResume } from "./home/homeMasterResume";
import { LoopRoll, loopRollNotes, loopRollSpan } from "./home/LoopRoll";
import { VinylFace } from "./home/VinylFace";
import { homeLoopWindowIndex, homeLoopWindows } from "./home/homeLoopWindows";
import { auditionSavedChord } from "./chordAudition";
import { HOME_WHEEL_KEY_ORDER, homeKeyCounts, initialKey, keyTonic, keyWheel, MODE_NAMES, WHEEL_NAMES, type KeyMode, type KeyWheel } from "./home/homeKeys";
import {
  loadTodayLoopState,
  localDateKey,
  resolveTodayLoop,
  saveTodayLoopState,
  swapTodayLoop,
  undoTodayLoopSwap,
  type TodayLoopState,
} from "./home/todayLoop";
import { formatWhen, useHomeSummary, HOME_RECENT_LARGE_LIMIT, HOME_RECENT_LIMIT, type HomeContinue, type HomeProgression, type HomeSummary } from "./home/useHomeSummary";
import { TruncText } from "./../components/ui/TruncText";
import {
  progressionBars,
  progressionBpm,
  progressionKey,
  progressionName,
  progressionSourceKind,
  progressionSourceLabels,
} from "./vault/progressionFacts";

type ProgressionRef = { ideaId: string; blockId: string };
type DailySwitch = { switched(nextId: string): void; restored(): void };

export interface HomeViewProps {
  ideas: SongIdea[];
  storedIdeas?: SongIdea[];
  practiceFile?: PracticeFileV2;
  bassPracticeAvailable: boolean;
  showRomanNumerals: boolean;
  openProgression: (ideaId: string, blockId: string) => void;
  openSongPractice?: () => void;
  openCapture: (mode: "midi" | "text") => void;
  /** P23-10 V12: with a key band cell (`major:0` …), the Vault opens on that key. */
  openVault: (keyCell?: string) => void;
  openChordDojo: (target?: ProgressionRef) => void;
  openBassPractice: (mode?: BassPracticeMode) => void;
  openVoicingLoop: (target: ProgressionRef) => void;
  /** P22-03 §1/§3: open the Voicing Loop itself (the picker) and resume the remembered Chord Dojo practice. */
  openVoicingLoopHome: () => void;
  resumeChordDojo: (entry: DojoRecentEntry) => void;
  updateProgressionBlock: (ideaId: string, blockId: string, changes: Partial<SavedProgressionBlock>) => boolean | "pending";
  /** P24-03: the empty-Vault guide's sample button. */
  onAddSamples?: () => void;
}

/** P22-03 §1: what the Bass Practice tabs call themselves (the Home's 「続きから」 uses the same words). */
const bassPracticeNames: Record<BassPracticeMode, string> = {
  degree: "度数",
  rhythm: "リズム",
  bassline: "コード進行のベース",
  "root-motion": "ルートの動き",
  midi: "MIDI のベースライン",
};

const practiceLabels: Record<PracticeKind | "edit", string> = {
  "chord-dojo": "Chord Dojo",
  "bass-practice": "Bass Practice",
  edit: "最後に更新",
};

/**
 * The Home's small line glyphs, drawn to the custom icon rules (24 grid, 1.8 stroke, round). Kept here rather than
 * from Lucide so the import box keeps its 26px icon.
 */
function Glyph({ d, size = 16, className }: { d: string; size?: 16 | 20; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d={d} />
    </svg>
  );
}
const PENCIL = "M4 20h4L18 10l-4-4L4 16zM13 7l4 4";
const ARROW = "M4 12h15M14 7l5 5-5 5";
const CLIPBOARD = "M7 4H6a2 2 0 00-2 2v13a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1M9 2.5h6v3.5H9zM8.5 11h7M8.5 14.5h7M8.5 18h4";
const CHEVRON = "M9.5 6l6 6-6 6";

const refOf = (entry: HomeProgression): ProgressionRef => ({ ideaId: entry.idea.id, blockId: entry.block.id });

/**
 * V411-01 §1-1: whether the window is at least 960px tall. A `matchMedia` listener (not a one-shot read) so the
 * 最近入れた進行 count follows a resize while the Home stays open; without `matchMedia` (jsdom) it stays at 3.
 */
export function useTallViewport(): boolean {
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const query = typeof window === "undefined" ? undefined : window.matchMedia?.("(min-height: 960px)");
    if (!query) return undefined;
    const update = () => setTall(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return tall;
}

/** A key as the Home shows it: 「F♯メジャー」, or 「キーなし」. */
function keyLabel(key: string | undefined): string {
  return key ? displayChordLabel(displayKey(key)!) : "キーなし";
}

export function HomeView({
  ideas,
  storedIdeas = ideas,
  practiceFile,
  bassPracticeAvailable,
  showRomanNumerals,
  openProgression,
  openCapture,
  openSongPractice,
  openVault,
  openChordDojo,
  openBassPractice,
  openVoicingLoop,
  openVoicingLoopHome,
  resumeChordDojo,
  updateProgressionBlock,
  onAddSamples,
}: HomeViewProps) {
  const notify = useNotify();
  const { sound } = usePreviewSound();
  const [now, setNow] = useState(() => new Date());
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("opened");
  const [keyDialog, setKeyDialog] = useState(false);
  const keyDialogClose = () => {
    const source = playbackController.getState().source;
    if (source?.kind === "home" && source.id?.startsWith("key:")) playbackController.stop();
    setKeyDialog(false);
  };
  // The loop and previews belong to this screen. Leave a new screen's audio alone.
  useLayoutEffect(() => () => {
    if (playbackController.getState().source?.kind === "home") playbackController.stop();
  }, []);
  const [shelfDrawerOpen, setShelfDrawerOpen] = useState(false);
  const drawerFold = useRef<HTMLDetailsElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement | null>(null);
  const openDrawer = (tab: DrawerTab, trigger: HTMLButtonElement) => {
    if (tab === "keys") { setKeyDialog(true); return; }
    drawerTrigger.current = trigger;
    setDrawerTab(tab);
    if (drawerFold.current) drawerFold.current.open = true;
    requestAnimationFrame(() => drawerFold.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus());
  };
  const summary = useHomeSummary(ideas, practiceFile, now);
  const recentLimit = useTallViewport() ? HOME_RECENT_LARGE_LIMIT : HOME_RECENT_LIMIT;
  const date = localDateKey(now);
  const [loopState, setLoopState] = useState<TodayLoopState>(() => loadTodayLoopState());
  const loopStateRef = useRef(loopState);
  loopStateRef.current = loopState;
  const resolvedLoop = useMemo(
    () => resolveTodayLoop(summary.loopCandidates, loopState, date),
    [date, loopState, summary.loopCandidates],
  );
  const loop = summary.progressions.find((entry) => entry.id === resolvedLoop.id);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (resolvedLoop.state === loopState) return;
    setLoopState(resolvedLoop.state);
    saveTodayLoopState(resolvedLoop.state);
  }, [loopState, resolvedLoop.state]);

  const playbackError = useCallback((error: unknown) => notify({
    tone: "error",
    message: error instanceof Error ? error.message : "コードを試聴できませんでした。",
  }), [notify]);

  const togglePin = useCallback((entry: HomeProgression) => {
    const stored = storedIdeas.find((idea) => idea.id === entry.idea.id)
      ?.progressionBlocks?.find((block) => block.id === entry.block.id);
    if (!stored) return;
    const pinned = !stored.pinned;
    if (updateProgressionBlock(entry.idea.id, stored.id, { pinned }) === false) return;
  }, [storedIdeas, updateProgressionBlock]);

  const swapLoop = useCallback(({ switched, restored }: DailySwitch) => {
    const result = swapTodayLoop(summary.loopCandidates, loopStateRef.current, date);
    if (!result.id || !result.previousId || result.id === result.previousId) {
      notify({ tone: "info", message: "ほかに入れ替えられる進行がありません" });
      return;
    }
    const { id: swappedId, previousId } = result;
    if (playbackController.getState().source?.id.startsWith("today-loop:")) playbackController.stop();
    loopStateRef.current = result.state;
    setLoopState(result.state);
    saveTodayLoopState(result.state);
    switched(swappedId);
    notify({
      tone: "info",
      message: "今日のループを入れ替えました",
      action: {
        label: "元に戻す",
        onClick: () => {
          const current = loopStateRef.current;
          if (current.picks[date] !== swappedId || localDateKey(new Date()) !== date) return;
          const previous = undoTodayLoopSwap(current, date, swappedId, previousId);
          loopStateRef.current = previous;
          setLoopState(previous);
          saveTodayLoopState(previous);
          restored();
        },
      },
    });
  }, [date, notify, summary.loopCandidates]);

  const songAvailable = Boolean(openSongPractice);
  const [songTitle, setSongTitle] = useState<string>();
  useEffect(() => {
    if (!songAvailable || !globalThis.indexedDB) return;
    let live = true;
    void import("../features/song-practice/library")
      .then(({ activeSongTitle }) => activeSongTitle())
      .then(title => { if (live) setSongTitle(title); })
      .catch(() => { /* Storage unavailable. Song Practice handles recovery on open. */ });
    return () => { live = false; };
  }, [songAvailable]);
  const songResume = songTitle && openSongPractice ? (
    <button type="button" className="lv-home-song-resume" onClick={openSongPractice}>
      <span>Song Practice</span>
      <strong className="truncate">{songTitle}</strong>
      <span>続ける</span>
    </button>
  ) : null;

  if (!summary.progressions.length) {
    return (
      <div className="lv-home lv-home-first-record">
        {songResume}
        <div className="lv-home-first-record-feature">
          <div className="lv-home-first-record-mark" aria-hidden="true">
            <VinylFace activeChord={-1} chordCount={4} side="—" musicalKey="NO RECORD" date={date.slice(5).replace("-", ".")} />
          </div>
          <FirstCaptureGuide
            appearance="first-record"
            onMidi={() => openCapture("midi")}
            onText={() => openCapture("text")}
            {...(onAddSamples ? { onSamples: onAddSamples } : {})}
          />
        </div>
        <FirstRecordSamples sound={sound} onError={playbackError} />
      </div>
    );
  }

  const continueFrom = summary.continueFrom;
  const master = continueFrom?.kind === "chord-dojo" && continueFrom.recent.kind === "master"
    ? homeMasterResume(continueFrom.recent, summary.masterProgress, readMaster251Prefs()) : undefined;
  const legacyContinueAction = (target: Extract<HomeContinue, { kind: "edit" }>) => {
    const ref = refOf(target.entry);
    if (target.via === "chord-dojo") openChordDojo(ref);
    else if (target.via === "bass-practice") openBassPractice();
    else openProgression(ref.ideaId, ref.blockId);
  };

  const resume = (
    continueFrom?.kind === "voicing-loop" ? (
      <ContinueCard
        entry={continueFrom.entry}
        label={`Voicing Loop · ${formatWhen(continueFrom.at, now)}`}
        icon={<VoicingLoopIcon size={20} />}
        continueKind="voicing-loop"
        sound={sound}
        onContinue={() => openVoicingLoop(refOf(continueFrom.entry))}
        onPlaybackError={playbackError}
      />
    ) : continueFrom?.kind === "chord-dojo" ? (
      <RecentContinueCard
        kind="chord-dojo"
        label={`Chord Dojo · ${formatWhen(continueFrom.at, now)}`}
        title={continueFrom.title}
        subtitle={continueFrom.subtitle}
        master={master}
        sound={sound}
        onPlaybackError={playbackError}
        onContinue={() => resumeChordDojo(continueFrom.recent)}
      />
    ) : continueFrom?.kind === "bass-practice" ? (
      <RecentContinueCard
        kind="bass-practice"
        label={`Bass Practice · ${formatWhen(continueFrom.at, now)}`}
        title={bassPracticeNames[continueFrom.mode]}
        onContinue={() => openBassPractice(continueFrom.mode)}
      />
    ) : continueFrom ? (
      <ContinueCard
        entry={continueFrom.entry}
        label={`${practiceLabels[continueFrom.via]} · ${formatWhen(continueFrom.at, now)}`}
        continueKind="edit"
        sound={sound}
        onContinue={() => legacyContinueAction(continueFrom)}
        onPlaybackError={playbackError}
      />
    ) : null
  );
  const recent = (
    <section aria-label="最近入れた進行" className="lv-home-recent">
      <div className="lv-home-head">
        <span className="lv-home-title">最近入れた進行</span>
        <span className="flex-1" />
        <button type="button" className="lv-home-link lv-home-all" onClick={() => openVault()}>
          Deck ですべて見る<Glyph d={CHEVRON} />
        </button>
      </div>
      <div className="lv-home-recent-list">
        {summary.recent.slice(0, recentLimit).map((entry) => (
          <RecentRow
            key={entry.id}
            entry={entry}
            now={now}
            sound={sound}
            onOpen={() => openProgression(entry.idea.id, entry.block.id)}
            onPractice={() => openVoicingLoop(refOf(entry))}
            onPlaybackError={playbackError}
          />
        ))}
      </div>
    </section>
  );
  const practice = (
    <PracticePanel
      summary={summary}
      now={now}
      bassPracticeAvailable={bassPracticeAvailable}
      openVoicingLoopHome={openVoicingLoopHome}
      openChordDojo={() => openChordDojo()}
      openBassPractice={() => openBassPractice()}
    />
  );
  const renderDrawer = (chooseRecord?: (item: HomeProgression) => void) => (
    <details className="lv-home-detail-fold lv-home-drawer-fold" id="home-record-drawer" ref={drawerFold}
      onToggle={event => setShelfDrawerOpen(event.currentTarget.open)}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.open = false;
        drawerTrigger.current?.focus();
      }}>
      <summary>棚の詳細</summary>
      <DrawerPanel
        tab={drawerTab}
        onTab={setDrawerTab}
        chooseRecord={chooseRecord}
        summary={summary}
        sound={sound}
        openProgression={openProgression}
        openVault={openVault}
        onPlaybackError={playbackError}
      />
    </details>
  );
  return (
    <div className="lv-home lv-home-board">
      {keyDialog ? (
        <Modal ariaLabelledBy="home-key-dialog-title" ariaDescribedBy="home-key-dialog-help" onClose={keyDialogClose}
          panelClassName="lv-home-key-dialog" layerClassName="z-[60]">
          <div className="lv-home-key-dialog-head">
            <div><span className="lv-home-kicker">Deck / 12 keys</span><h2 id="home-key-dialog-title">キーで聴く</h2></div>
            <button type="button" className="lv-home-key-dialog-close" aria-label="閉じる" data-autofocus onClick={keyDialogClose}>×</button>
          </div>
          <KeyDrawer listenDialog progressions={summary.progressions} sound={sound} onPlaybackError={playbackError}
            openVault={(key) => { keyDialogClose(); openVault(key); }} />
          <div className="lv-home-key-dialog-foot">
            <Button variant="neutral" size="sm" onClick={() => { keyDialogClose(); openVault(); }}>Deck ですべて見る</Button>
            <p id="home-key-dialog-help">色の濃さは保存した進行の数です。中央で長調と短調を切り替え、曲名で試聴できます。</p>
          </div>
        </Modal>
      ) : null}
      {loop ? (
        <TodayLoopCard
          now={now}
          today={loop}
          collection={[loop, ...summary.progressions.filter(candidate => candidate.id !== loop.id)]}
          showDegrees={showRomanNumerals}
          sound={sound}
          onSwap={swapLoop}
          onPin={togglePin}
          onVoicingLoop={item => openVoicingLoop(refOf(item))}
          onChordDojo={item => openChordDojo(refOf(item))}
          onOpen={item => openProgression(item.idea.id, item.block.id)}
          onAdd={() => openCapture("midi")}
          onOpenDeck={() => openVault()}
          onOpenDrawer={openDrawer}
          onShowTranspose={() => { if (drawerFold.current) drawerFold.current.open = false; }}
          shelfDrawerOpen={shelfDrawerOpen || keyDialog}
          onPlaybackError={playbackError}
          resume={songResume ? <>{resume}{songResume}</> : resume}
          practice={practice}
          recent={recent}
          renderDrawer={renderDrawer}
        />
      ) : (
        <div className="lv-home-liner" data-testid="home-liner">{resume}{practice}<div>{recent}{renderDrawer()}</div></div>
      )}
      <div className="lv-home-explore">
        <section aria-label="取り込む" className="lv-home-panel lv-home-import">
          <span className="lv-home-kicker">取り込む</span>
          <button type="button" className="lv-home-drop" onClick={() => openCapture("midi")}>
            <ImportIcon size={20} className="text-[var(--lv-accent)]" />
            <span className="text-[14px] font-semibold text-[var(--lv-text)]">MIDI から取り込む</span>
            <span className="text-[12px] text-[var(--lv-text-muted)]">取り込むを開いてファイルを選ぶ</span>
          </button>
          <button type="button" className="lv-home-row-button" onClick={() => openCapture("text")}>
            <span className="lv-home-text-icon"><Glyph d={CLIPBOARD} size={20} /></span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[14px] font-semibold">コード譜のテキストを貼り付け</span>
              <span className="lv-home-text-demo" aria-hidden="true">
                <span className="lv-home-text-src">Dm7 | G7 | Cmaj7</span>
                <Glyph d={ARROW} className="lv-home-text-arrow" />
                <span className="lv-home-text-chips">
                  <span data-fn="SD">Dm7</span><span data-fn="D">G7</span><span data-fn="T">Cmaj7</span>
                </span>
              </span>
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}

function ContinueCard({ entry, label, icon, continueKind, sound, onContinue, onPlaybackError }: {
  entry: HomeProgression;
  label: string;
  icon?: ReactNode;
  continueKind: "voicing-loop" | "edit";
  sound: PreviewSound;
  onContinue: () => void;
  onPlaybackError: (error: unknown) => void;
}) {
  const { idea, block } = entry;
  const source: PlayingSource = { kind: "home", id: `continue:${entry.id}` };
  const perBar = beatsPerBar(block.timeSignature);
  const current = useTimelinePlayhead(source, block.chords, progressionBpm(idea, block), perBar);
  const bars = progressionBars(block);
  const currentBar = current >= 0 ? block.chords[current]?.bar : undefined;
  const cells = barCells(block, 16);
  return (
    <section aria-label="続きから" className="lv-home-continue" data-testid="home-continue" data-continue-kind={continueKind}>
      <div className="lv-home-continue-row">
        <span className="lv-home-continue-icon" data-kind={continueKind}>{icon ?? <PencilMark />}</span>
        <div className="min-w-0 flex-1">
          <p className="lv-home-continue-label"><span className="lv-home-kicker" data-accent="true">続きから</span><LinerCode>01 / RESUME</LinerCode></p>
          <TruncText as="div" className="lv-home-resume-context" text={label} />
          <div className="lv-home-continue-what">
            <TruncText as="h2" className="truncate" text={progressionName(idea, block)} />
            <ProgressionMeta idea={idea} block={block} bars={bars} inline />
          </div>
        </div>
        <div className="lv-home-resume-actions">
          <TimelinePlayButton
            source={source}
            block={block}
            idea={idea}
            sound={sound}
            className="lv-button-neutral inline-flex h-9 items-center gap-2 px-3.5 text-[13px] font-semibold"
            showLabel
            onError={onPlaybackError}
          />
          <Button variant="neutral" data-home-resume aria-keyshortcuts="Enter" onClick={onContinue}>続ける<kbd aria-hidden="true">Enter</kbd></Button>
        </div>
      </div>
      <div className="lv-home-strip" aria-label="進行の帯">
        {cells.map((cell) => (
          <div
            key={cell.bar}
            className="lv-home-strip-cell"
            data-hold={!cell.chords.length}
            data-current={currentBar === cell.bar}
          >
            {cell.chords.map((index) => (
              <StripChord key={index} entry={entry} index={index} sound={sound} onPlaybackError={onPlaybackError} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function PencilMark() {
  return <Glyph d={PENCIL} size={20} />;
}

/**
 * P22-03 §1: the 「続きから」 of a practice that has no Vault progression of its own (Chord Dojo, Bass Practice).
 * P23-61 §1: the card is one row tall — no empty bar strip below it (that used to keep the taller height).
 */
function RecentContinueCard({ kind, label, title, subtitle, master, sound, onPlaybackError, onContinue }: {
  kind: "chord-dojo" | "bass-practice";
  label: string;
  title: string;
  subtitle?: string;
  master?: HomeMasterResume;
  sound?: PreviewSound;
  onPlaybackError?: (error: unknown) => void;
  onContinue: () => void;
}) {
  const source: PlayingSource = { kind: "home", id: "resume:master-reference" };
  const playback = usePlaybackState();
  const active = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  return (
    <section aria-label="続きから" className="lv-home-continue" data-testid="home-continue" data-continue-kind={kind}>
      <div className="lv-home-continue-row">
        <span className="lv-home-continue-icon" data-kind={kind}>
          {kind === "chord-dojo" ? <ChordDojoIcon size={20} /> : <BassPracticeIcon size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="lv-home-continue-label"><span className="lv-home-kicker" data-accent="true">続きから</span><LinerCode>01 / RESUME</LinerCode></p>
          <TruncText as="div" className="lv-home-resume-context" text={label} />
          <div className="lv-home-continue-what">
            <TruncText as="h2" className="truncate" text={title} />
            {subtitle ? <TruncText className="lv-home-meta-inline" text={subtitle} /> : null}
            {master ? <span className="lv-home-resume-progress" data-testid="home-master-resume-progress">12 キー中 {master.learned} キー</span> : null}
          </div>
        </div>
        <div className="lv-home-resume-actions">
          <Button variant="neutral" data-home-resume aria-keyshortcuts="Enter" onClick={onContinue}>続ける<kbd aria-hidden="true">Enter</kbd></Button>
          {master && sound && onPlaybackError ? (
            <button className="lv-button-neutral inline-flex items-center" type="button" aria-pressed={active}
              data-testid="home-master-resume-preview"
              aria-label={active ? "2-5-1 Master のお手本を止める" : `2-5-1 Master ${displayChordLabel(master.keyName)} のお手本を試聴`}
              onClick={() => void playbackController.toggle(source, master.makePreview(sound)).catch(onPlaybackError)}>
              {active ? <StopFilledIcon size={16} /> : <PlayFilledIcon size={16} />}
              {active ? "停止" : "試聴"}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

const firstRecordSamples = [...SAMPLE_PROGRESSIONS].reverse().map(buildSampleProgression);

function FirstRecordSamples({ sound, onError }: { sound: PreviewSound; onError: (error: unknown) => void }) {
  const playback = usePlaybackState();
  const { bpm } = useGlobalBpm();
  useEffect(() => () => {
    const current = playbackController.getState().source;
    if (current?.kind === "home" && current.id.startsWith("first-record-sample:")) playbackController.stop();
  }, []);
  return (
    <div className="lv-home-first-record-samples" role="group" aria-label="サンプルの試聴">
      {firstRecordSamples.map((sample, index) => {
        const source: PlayingSource = { kind: "home", id: `first-record-sample:${sample.spec.id}` };
        const active = playback.status !== "idle" && samePlaybackSource(playback.source, source);
        return (
          <button key={sample.spec.id} type="button" data-testid="first-record-sample" aria-pressed={active}
            aria-label={`${active ? "停止" : "試聴"}：${sample.spec.name}`}
            onClick={() => void playbackController.toggle(source, {
              type: "timeline", timeline: sample.chords, beatsPerBar: sample.beatsPerBar, bpm, sound,
              explicitMidiNotesByEventId: resolveTimelineVoicings(sample.chords, true),
            }).catch(onError)}>
            <span className="lv-home-kicker">SAMPLE {String(index + 1).padStart(2, "0")}</span>
            <strong>{sample.spec.name}</strong>
            <span className="lv-home-first-record-chords">{sample.chords.map(item => displayChordLabel(item.chord.label)).join(" ")}</span>
            {active ? <StopFilledIcon size={16} /> : <PlayFilledIcon size={16} />}
          </button>
        );
      })}
    </div>
  );
}

function LinerCode({ children }: { children: ReactNode }) {
  return <span className="lv-home-liner-code">{children}</span>;
}

type HomeShelfChoice = { todayId: string; entryId: string; tonic?: number };
type HomeShelfUndo = { choice: HomeShelfChoice; beat: number; playing: boolean };
type DailyLoopHandoff = HomeShelfUndo & { parked: boolean; window: number };

function TodayLoopCard({ now, today, collection, showDegrees, sound, onSwap, onPin, onVoicingLoop, onChordDojo, onOpen, onAdd, onOpenDeck, onOpenDrawer, onShowTranspose, shelfDrawerOpen, onPlaybackError, resume, practice, recent, renderDrawer }: {
  now: Date;
  today: HomeProgression;
  collection: readonly HomeProgression[];
  showDegrees: boolean;
  sound: PreviewSound;
  onSwap: (flow: DailySwitch) => void;
  onPin: (item: HomeProgression) => void;
  onVoicingLoop: (item: HomeProgression) => void;
  onChordDojo: (item: HomeProgression) => void;
  onOpen: (item: HomeProgression) => void;
  onAdd: () => void;
  onOpenDeck: () => void;
  onOpenDrawer: (tab: DrawerTab, trigger: HTMLButtonElement) => void;
  onShowTranspose: () => void;
  shelfDrawerOpen: boolean;
  resume: ReactNode;
  practice: ReactNode;
  recent: ReactNode;
  renderDrawer: (chooseRecord: (item: HomeProgression) => void) => ReactNode;
  onPlaybackError: (error: unknown) => void;
}) {
  const [selected, setSelected] = useState<HomeShelfChoice>();
  const [undo, setUndo] = useState<HomeShelfUndo[]>([]);
  const [handoff, setHandoff] = useState<DailyLoopHandoff>();
  const loopRef = useRef<HTMLElement>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const choice = selected?.todayId === today.id ? selected : { todayId: today.id, entryId: today.id };
  const stored = collection.find(candidate => candidate.id === choice.entryId) ?? today;
  const originalKey = keyTonic(progressionKey(stored.idea, stored.block));
  const originalPc = originalKey?.tonicPc;
  const originalMode = originalKey?.mode;
  const shifted = useMemo(() => choice.tonic === undefined || originalPc === undefined || !originalMode
    ? undefined : transposeTodayLoop(stored.block, originalPc, choice.tonic, originalMode),
  [choice.tonic, originalMode, originalPc, stored.block]);
  const entry = shifted ? { ...stored, block: shifted } : stored;
  const { idea, block } = entry;
  const records = collection.slice(0, 6);
  if (!records.some(item => item.id === stored.id)) records.splice(5, 1, stored);
  const { bpm: commonBpm, openTempo } = useGlobalBpm();
  const { source, playing, parkedBeat, readBeatMs, pauseOrPlay, start, setCue, stop } =
    useTodayLoopTransport(entry.id, block, commonBpm, sound, onPlaybackError);
  const meter = beatsPerBar(block.timeSignature);
  const sounded = useTimelinePlayhead(source, block.chords, 60, meter, 0, readBeatMs);
  // Keep the stylus on the cued chord until the audible clock takes over.
  const current = playing
    ? (sounded >= 0 ? sounded : timelineIndexAt(readBeatMs(), block.chords, 60, meter))
    : parkedBeat !== undefined ? timelineIndexAt(parkedBeat * 1000, block.chords, 60, meter) : -1;
  const beatOf = (item: SavedProgressionBlock["chords"][number]) => (item.bar - 1) * meter + item.beat - 1;
  const origin = block.chords.length ? Math.min(...block.chords.map(beatOf)) : 0;
  const cueChord = (index: number) => {
    const event = block.chords[index];
    if (!event) return;
    const beat = beatOf(event) - origin;
    if (playing) start(beat);
    else {
      setCue(beat);
      previewChord(entry, index, { kind: "home", id: `chip:${entry.id}:${index}` }, sound, onPlaybackError);
    }
  };
  const remember = () => {
    const beat = Math.max(0, readBeatMs() / 1000);
    setUndo(previous => [...previous.slice(-23), { choice, beat, playing }]);
  };
  const candidates = useMemo(() => originalMode ? HOME_WHEEL_KEY_ORDER.map(pc => keyCatalogForMode(originalMode)[pc]!) : [], [originalMode]);
  const keyCounts = useMemo(() => originalMode ? homeKeyCounts(collection, originalMode) : [], [collection, originalMode]);
  const largestKeyCount = Math.max(1, ...keyCounts);
  const prior = [...undo].reverse().find(item => item.choice.todayId === today.id);
  const restore = () => {
    if (!prior) return;
    const item = collection.find(candidate => candidate.id === prior.choice.entryId);
    if (!item) { setUndo(list => list.filter(value => value !== prior)); return; }
    const tonic = keyTonic(progressionKey(item.idea, item.block));
    const preview = tonic && prior.choice.tonic !== undefined
      ? transposeTodayLoop(item.block, tonic.tonicPc, prior.choice.tonic, tonic.mode) ?? item.block : item.block;
    setUndo(list => list.filter(value => value !== prior));
    setSelected(prior.choice);
    if (prior.playing) start(prior.beat, preview, item.id);
    else {
      stop();
      if (prior.beat > 0) setCue(prior.beat, item.id);
    }
  };
  const chooseRecord = (item: HomeProgression) => {
    if (item.id === entry.id && choice.tonic === undefined) { pauseOrPlay(); return; }
    remember();
    setSelected({ todayId: today.id, entryId: item.id });
    if (playing) start(0, item.block, item.id);
    else stop();
  };
  const chooseTonic = (tonic: number) => {
    if (originalPc === undefined || !originalMode) return;
    const preview = transposeTodayLoop(stored.block, originalPc, tonic, originalMode);
    if (!preview) {
      onPlaybackError(new Error("音域を保てないため、このキーでは試聴できません。"));
      return;
    }
    remember();
    setSelected({ ...choice, tonic: tonic === originalPc ? undefined : tonic });
    start(0, preview, stored.id);
  };
  const key = progressionKey(idea, block);
  const pinned = Boolean(block.pinned);
  const roles = useMemo(() => chordRoles(block, key), [block, key]);
  const bars = progressionBars(block);
  const windows = useMemo(() => homeLoopWindows(block.chords, bars), [block.chords, bars]);
  const [manualWindow, setManualWindow] = useState({ id: entry.id, index: 0 });
  useEffect(() => {
    if (!handoff || handoff.choice.todayId !== today.id || handoff.choice.entryId !== entry.id) return;
    setHandoff(undefined);
    setManualWindow({ id: entry.id, index: handoff.window });
    if (handoff.playing) start(handoff.beat);
    else if (handoff.parked) setCue(handoff.beat);
  }, [entry.id, handoff, setCue, start, today.id]);

  const changeDailyLoop = () => {
    const previous: DailyLoopHandoff = {
      choice, beat: Math.max(0, readBeatMs() / 1000), playing,
      parked: parkedBeat !== undefined, window: manualWindow.id === entry.id ? manualWindow.index : 0,
    };
    onSwap({
      switched(nextId) {
        stop();
        setSelected(undefined);
        setHandoff({ choice: { todayId: nextId, entryId: nextId }, beat: 0, playing, parked: false, window: 0 });
      },
      restored() {
        // This toast can outlive the Home. Restore the daily pick there without seizing another screen's audio.
        if (!mounted.current) return;
        const active = playbackController.getState().source;
        if (active?.kind === "home" && active.id.startsWith("today-loop:")) playbackController.stop();
        setSelected(previous.choice);
        setHandoff(previous);
      },
    });
  };
  const windowIndex = homeLoopWindowIndex(windows, playing || parkedBeat !== undefined ? current : -1, manualWindow.id === entry.id ? manualWindow.index : 0);
  const shown = windows[windowIndex]!;
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
      const main = loopRef.current?.closest("main");
      if (!main) return;
      const target = event.target;
      if (target instanceof Element && target !== document.body && target !== main) {
        if (!main.contains(target) || target.closest('input, textarea, select, button, a, [contenteditable], [role="button"], [role="combobox"], [role="spinbutton"], [tabindex]')) return;
      }
      if ([...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')].some(el =>
        !el.closest('[hidden], [inert]') && el.getClientRects().length > 0)) return;
      if (event.key === " " && block.chords.length) {
        event.preventDefault();
        pauseOrPlay();
      } else if (event.key === "Escape" && (playing || parkedBeat !== undefined)) {
        event.preventDefault();
        stop();
      } else if (event.key === "Enter") {
        const resume = main.querySelector<HTMLButtonElement>("[data-home-resume]");
        if (!resume || resume.disabled) return;
        event.preventDefault();
        resume.click();
      } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && block.chords.length) {
        event.preventDefault();
        const firstBar = Math.floor(origin / meter) + 1;
        const lastBar = Math.max(firstBar, ...block.chords.map(chord => chord.bar));
        const position = readBeatMs() / 1000;
        const currentBar = position >= 0 ? Math.floor((origin + position) / meter) + 1 : shown.firstBar;
        const direction = event.key === "ArrowRight" ? 1 : -1;
        const count = lastBar - firstBar + 1;
        const nextBar = firstBar + ((currentBar - firstBar + direction) % count + count) % count;
        const cursor = Math.max(0, (nextBar - 1) * meter - origin);
        if (playing) start(cursor);
        else {
          setCue(cursor);
          const matched = timelineIndexAt(cursor * 1000, block.chords, 60, meter);
          if (matched >= 0) previewChord(entry, matched, { kind: "home", id: `chip:${entry.id}:${matched}` }, sound, onPlaybackError);
        }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [block.chords, entry, meter, onPlaybackError, origin, parkedBeat, pauseOrPlay, playing, readBeatMs, setCue, shown.firstBar, sound, start, stop]);
  const visibleChords = block.chords.slice(shown.offset, shown.offset + shown.count);
  const vinylNotes = useMemo(() => loopRollNotes(block, shown.count, meter, shown.offset)
    .map(({ chord, pitch, y }) => ({ chord: chord - shown.offset, pitch, y })), [block, meter, shown.count, shown.offset]);
  const side = String.fromCharCode(65 + Math.max(0, records.findIndex(item => item.id === stored.id)));
  const vinylDate = `${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  const spans = useMemo(() => Array.from({ length: shown.count }, (_, index) =>
    loopRollSpan(block.chords, shown.offset + index, meter)), [block.chords, meter, shown.count, shown.offset]);
  const selectedOnRecord = current >= shown.offset && current < shown.offset + shown.count
    ? current - shown.offset
    : -1;
  const [midiExportEnabled] = useState(isProgressionMidiExportEnabled);
  const notify = useNotify();
  const midiExport = useMemo(() => {
    if (!midiExportEnabled) return undefined;
    try {
      return { result: buildProgressionMidi(block, { ideaBpm: idea.bpm }) };
    } catch {
      return { disabledReason: "この進行はMIDIに書き出せません。" };
    }
  }, [block, idea.bpm, midiExportEnabled]);
  return (
    <section ref={loopRef} aria-label="今日のループ" className="lv-home-loop lv-home-loop-v5" data-testid="home-today-loop" data-progression-id={entry.id}>
      <div className="lv-home-feature" data-testid="home-feature" onKeyDown={event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "Escape" && (playing || parkedBeat !== undefined)) {
          event.preventDefault(); event.stopPropagation(); stop(); return;
        }
        if (event.target instanceof HTMLElement && event.target.closest('[data-home-loop-chord], .lv-home-loop-record') &&
          (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          const delta = event.key === "ArrowRight" ? 1 : -1;
          const focused = event.target.closest<HTMLElement>('[data-home-loop-chord]')?.dataset.homeLoopChord;
          const base = focused === undefined ? current : Number(focused);
          cueChord(Math.max(0, Math.min(block.chords.length - 1, base + delta)));
        }
      }}>
        <div className="lv-home-loop-lead">
          <div className="lv-home-loop-transport">
            <button type="button" className="lv-home-loop-play lv-home-loop-record" data-cued={!playing && parkedBeat !== undefined || undefined} aria-pressed={playing} aria-keyshortcuts="Space Escape ArrowLeft ArrowRight"
              aria-label={playing ? "一時停止" : parkedBeat !== undefined ? "今日のループを続けて再生" : "今日のループを再生"}
              onClick={pauseOrPlay}>
              <span className="lv-home-key-play" aria-hidden="true">{playing ? "Ⅱ" : <PlayFilledIcon size={20} />}</span>
              <VinylFace activeChord={selectedOnRecord} chordCount={shown.count} notes={vinylNotes}
                transport={{ playing, parkedBeat, readBeatMs, origin, meter, spans }}
                side={side} tempo={commonBpm} musicalKey={key ? displayKey(key) : undefined} date={vinylDate} />
            </button>
          </div>
          <div className="lv-home-loop-heading-wrap min-w-0">
            <span className="lv-home-kicker hd-side" data-accent="true">
              <span className="sr-only">{stored.id === today.id ? "今日のループ" : "棚から選択"}</span>
              <span aria-hidden="true">{stored.id === today.id ? "TODAY’S LOOP" : "FROM THE SHELF"}{"\u3000"}/{"\u3000"}SIDE {side}</span>
            </span>
            <div className="lv-home-loop-heading">
              <TruncText as="h1" className="lv-home-loop-title" data-selectable text={progressionName(idea, block)} />
              {playing ? <HomeEqualizer /> : null}
            </div>
          </div>
          <div className="lv-home-feature-metadata">
            <span>{keyLabel(key)}</span>
            <span>{progressionBars(block)}小節</span>
            <span className="lv-home-preview-tempo" data-testid="home-preview-tempo">
              <button type="button" aria-label={`試聴 ${commonBpm} BPM、共通テンポを変更`} aria-haspopup="dialog" onClick={openTempo}>{commonBpm} BPM <ChevronDown size={16} aria-hidden="true" /></button>
            </span>
            <div className="lv-home-loop-tools">
              <IconButton
                label={pinned ? "お気に入りから外す" : "お気に入りに追加"}
                variant="ghost"
                aria-pressed={pinned}
                className={pinned ? "lv-home-feature-favorite text-[var(--lv-accent)]" : "lv-home-feature-favorite text-[var(--lv-text-secondary)]"}
                onClick={() => onPin(stored)}
              >
                <FavoriteIcon size={20} fill={pinned ? "currentColor" : "none"} />
                <span aria-hidden="true" className="lv-home-feature-favorite-label">お気に入り</span>
              </IconButton>
              <Button variant="neutral" className="lv-home-edit" onClick={() => onOpen(stored)}>
                <Glyph d={PENCIL} />開いて編集
              </Button>
            </div>
          </div>
        </div>
        {windows.length > 1 ? (
          <div className="lv-home-loop-pages" aria-label="今日のループの表示区間">
            <button type="button" aria-label="前の4小節" disabled={playing || windowIndex === 0}
              onClick={() => { stop(); setManualWindow({ id: entry.id, index: windowIndex - 1 }); }}><ChevronLeftIcon size={16} /></button>
            <span data-testid="home-loop-window" aria-live={playing ? "off" : "polite"}>
              {shown.firstBar}〜{shown.lastBar}小節
            </span>
            <button type="button" aria-label="次の4小節" disabled={playing || windowIndex === windows.length - 1}
              onClick={() => { stop(); setManualWindow({ id: entry.id, index: windowIndex + 1 }); }}><ChevronLeftIcon size={16} className="rotate-180" /></button>
          </div>
        ) : null}
        <div className="lv-home-loop-window" style={visibleChords.length > 4 ? { "--lv-home-window-width": `${visibleChords.length * 57}px` } as CSSProperties : undefined}>
          {visibleChords.length ? (
            <>
              <div className="lv-home-chips" data-dense={visibleChords.length > 4 || undefined}>
                {visibleChords.map((event, indexInWindow) => {
                  const index = shown.offset + indexInWindow;
                  return (
                    <ChordChip
                      key={event.eventId ?? `${event.bar}:${event.beat}:${index}`}
                      entry={entry}
                      index={index}
                      role={roles[index]}
                      degree={showDegrees ? displayDegreeLabel(degreeOf(event.chord, key)?.label) : undefined}
                      current={current === index}
                      sound={sound}
                      onPlaybackError={onPlaybackError}
                      onCue={() => cueChord(index)}
                    />
                  );
                })}
              </div>
              <LoopRoll
                block={block}
                limit={shown.count}
                offset={shown.offset}
                source={source}
                current={current}
                bpm={60}
                readElapsedMs={readBeatMs}
                parked={parkedBeat !== undefined}
                onCue={cueChord}
                beatsPerBar={beatsPerBar(block.timeSignature)}
              />
            </>
          ) : <p className="lv-home-empty">この範囲には新しいコードの始まりがありません。</p>}
        </div>
        <div className="lv-home-loop-actions">
          <div className="lv-home-play-controls" data-engaged={playing || parkedBeat !== undefined || undefined}>
            <Button variant="neutral" className="lv-home-go lv-home-feature-play" data-testid="home-feature-play" aria-pressed={playing}
              aria-label={playing ? "ループを一時停止" : parkedBeat === undefined ? "ループを再生" : "ループを続きから再生"}
              aria-keyshortcuts="Space" onClick={pauseOrPlay}>
              {playing ? <span aria-hidden="true">Ⅱ</span> : <Play size={16} aria-hidden="true" />}
              {playing ? "一時停止" : parkedBeat === undefined ? "針を落とす" : "再開"}
              <kbd aria-hidden="true">Space</kbd>
            </Button>
            {playing || parkedBeat !== undefined ? (
              <Button variant="neutral" className="lv-home-go lv-home-loop-reset" aria-keyshortcuts="Escape" onClick={stop}>
                <StopFilledIcon size={16} />停止
              </Button>
            ) : null}
          </div>
          <Button variant="neutral" className="lv-home-go" aria-label="Voicing Loop で弾く" onClick={() => onVoicingLoop(stored)}>
            <Piano size={16} aria-hidden="true" />弾く
          </Button>
          <Button variant="neutral" className="lv-home-go" aria-label="Chord Dojo で覚える" onClick={() => onChordDojo(stored)}>
            <BookOpen size={16} aria-hidden="true" />覚える
          </Button>
            {midiExport ? (
              <ProgressionMidiControl
                label="MIDI を DAW へ"
                progressionName={progressionName(idea, block)}
                result={midiExport.result}
                compactStatus
                setToast={(message, tone) => notify({ message, tone })}
              />
            ) : null}
            <Button variant="neutral" size="sm" className="lv-home-go" onClick={changeDailyLoop}>
              <RefreshCw size={16} aria-hidden="true" />
              他のループ
            </Button>
        </div>
      </div>
      <div className="lv-home-liner" data-testid="home-liner">
        <div className="lv-home-liner-resume">
          {resume ?? (
            <section aria-label="最初の練習" className="lv-home-liner-empty">
              <span className="lv-home-kicker">最初の練習</span> <LinerCode>01 / START</LinerCode>
              <p>練習を始めると、ここから再開できます。</p>
            </section>
          )}
        </div>
        {practice}
        <div className="lv-home-liner-shelf">
          <div className="lv-home-shelf" aria-label="レコード棚">
            <div className="lv-home-shelf-head">
              <span className="lv-home-kicker">棚{"\u3000"}—{"\u3000"}最近入れた進行</span><LinerCode>03 / SHELF</LinerCode>
              <span className="flex-1" />
              {prior ? <Button variant="neutral" size="sm" onClick={restore}>前へ戻す</Button> : null}
              <button type="button" className="lv-home-link lv-home-all" onClick={onOpenDeck}><PanelsTopLeft size={16} aria-hidden="true" />Deck ですべて見る</button>
            </div>
            <div className="lv-home-shelf-records">
              {records.map((item, index) => {
                const title = progressionName(item.idea, item.block);
                const sample = item.block.tags.includes(SAMPLE_PROGRESSION_TAG) ? SAMPLE_PROGRESSIONS.find(item => item.title === title) : undefined;
                return (
                  <button key={item.id} type="button" className="lv-tip-host" aria-pressed={entry.id === item.id}
                    aria-label={`棚から選ぶ：${title}`}
                    data-side={String.fromCharCode(65 + index)} onClick={() => chooseRecord(item)}>
                    <span className="lv-home-sleeve-key" aria-hidden="true">{keyLabel(progressionKey(item.idea, item.block)).replace(/(メジャー|マイナー)$/, "")}</span>
                    <span className="lv-home-sleeve-name">{sample?.name ?? title}</span>
                    <span className="lv-home-sleeve-index" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                    <HoverTip placement="top" className="lv-tip-wrap">{title}</HoverTip>
                  </button>
                );
              })}
              <Button variant="neutral" size="sm" className="lv-home-shelf-add" onClick={onAdd}><span aria-hidden="true">＋</span><span>取り込む</span></Button>
            </div>
            <div className="lv-home-shelf-choices" role="group" aria-label="棚の見方">
              {candidates.length ? <button type="button" className="lv-home-link" aria-controls="home-key-distribution"
                aria-pressed={!shelfDrawerOpen} onClick={onShowTranspose}>移調</button> : null}
              <button type="button" className="lv-home-link" aria-controls="home-record-drawer" onClick={event => onOpenDrawer("opened", event.currentTarget)} aria-label="よく開く進行">よく開く</button>
              <button type="button" className="lv-home-link" aria-haspopup="dialog" onClick={event => onOpenDrawer("keys", event.currentTarget)}>キーで聴く</button>
            </div>
            {candidates.length ? <div className="lv-home-transpose" id="home-key-distribution"
              hidden={shelfDrawerOpen} data-testid="home-key-distribution">
              <div className="lv-home-transpose-keys" role="group" aria-label="移調して聴く・保存進行のキー別件数">
                {candidates.map(option => {
                  const count = keyCounts[option.tonicPitchClass] ?? 0;
                  return <button key={option.tonicPitchClass} type="button" className="lv-tip-host"
                    aria-label={`${option.labels.ja}に移調して聴く`}
                    aria-pressed={(choice.tonic ?? originalPc) === option.tonicPitchClass}
                    data-key-count={count} onClick={() => chooseTonic(option.tonicPitchClass)}>
                    <i aria-hidden="true" className="lv-home-key-height" style={{ "--lv-home-key-count": count / largestKeyCount } as CSSProperties} />
                    <span>{displayChordLabel(option.canonicalName)}<span className="sr-only">、保存した進行 {count} 件</span></span>
                    <HoverTip placement="top">{`${option.labels.ja}：保存した進行 ${count} 件`}</HoverTip>
                  </button>;
                })}
              </div>
            </div> : null}
          </div>
          <details className="lv-home-detail-fold lv-home-recent-fold">
            <summary>最近入れた進行の詳細</summary>
            {recent}
          </details>
          {renderDrawer(item => {
            chooseRecord(item);
            loopRef.current?.querySelector<HTMLElement>(".lv-home-loop-record")?.focus();
          })}
        </div>
      </div>
    </section>
  );
}

/** T1: the role of each chord (T / SD / SDm / D), only when the progression's key is known. */
function chordRoles(block: SavedProgressionBlock, key: string | undefined): string[] {
  const tonic = keyTonic(key);
  if (!tonic) return block.chords.map(() => "");
  return progressionFunctions(block.chords.map(({ chord }) => ({
    rootPc: chord.root,
    quality: chord.quality,
    tensions: chord.tensions,
    ...(chord.bass === undefined ? {} : { bassPc: chord.bass }),
  })), tonic).map((result) => result.kind);
}

function ChordChip({ entry, index, role, degree, current, sound, onPlaybackError, onCue }: {
  entry: HomeProgression;
  index: number;
  role?: string;
  degree?: string;
  current: boolean;
  sound: PreviewSound;
  onPlaybackError: (error: unknown) => void;
  onCue?: () => void;
}) {
  const event = entry.block.chords[index];
  const source: PlayingSource = { kind: "home", id: `chip:${entry.id}:${index}` };
  return (
    <button
      type="button"
      className="lv-home-chip"
      style={{ flexGrow: Math.max(1, event.durationBeats) }}
      data-current={current}
      data-fn={role || undefined}
      data-home-loop-chord={index}
      data-wordy={event.chord.label.length > 7 ? "long" : event.chord.label.length > 5 ? "medium" : undefined}
      aria-label={`試聴: ${event.chord.label}`}
      onClick={onCue ?? (() => previewChord(entry, index, source, sound, onPlaybackError))}
    >
      <span className="lv-home-chip-sub">{degree ?? `${event.bar}小節`}</span>
      <span className="lv-home-chip-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
      <ChordName label={event.chord.label} className="lv-home-chip-name" />
    </button>
  );
}

/** 続きから: one chord of the bar strip; plays like a 今日のループ chip and lights while it sounds. */
function StripChord({ entry, index, sound, onPlaybackError }: {
  entry: HomeProgression;
  index: number;
  sound: PreviewSound;
  onPlaybackError: (error: unknown) => void;
}) {
  const label = entry.block.chords[index].chord.label;
  const source: PlayingSource = { kind: "home", id: `strip:${entry.id}:${index}` };
  const playback = usePlaybackState();
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  return (
    <button
      type="button"
      className="lv-home-strip-chord"
      data-playing={playing}
      aria-label={`試聴: ${label}`}
      onClick={() => previewChord(entry, index, source, sound, onPlaybackError)}
    >
      <ChordName label={label} />
    </button>
  );
}

/** 最近入れた進行 (N2): one small chord; it plays and the row does not open. */
function RecentChord({ entry, index, sound, onPlaybackError }: {
  entry: HomeProgression;
  index: number;
  sound: PreviewSound;
  onPlaybackError: (error: unknown) => void;
}) {
  const label = entry.block.chords[index].chord.label;
  const source: PlayingSource = { kind: "home", id: `recent-chord:${entry.id}:${index}` };
  const playback = usePlaybackState();
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  return (
    <button
      type="button"
      className="lv-home-recent-chip"
      data-playing={playing}
      aria-label={`試聴: ${label}`}
      onClick={(event) => {
        event.stopPropagation();
        previewChord(entry, index, source, sound, onPlaybackError);
      }}
    >
      <ChordName label={label} />
    </button>
  );
}

function previewChord(entry: HomeProgression, index: number, source: PlayingSource, sound: PreviewSound, onError: (error: unknown) => void) {
  void auditionSavedChord(entry.block, index, source, sound).catch(onError);
}

function PracticePanel({ summary, now, bassPracticeAvailable, openVoicingLoopHome, openChordDojo, openBassPractice }: {
  summary: HomeSummary;
  now: Date;
  bassPracticeAvailable: boolean;
  openVoicingLoopHome: () => void;
  openChordDojo: () => void;
  openBassPractice: () => void;
}) {
  const voicingLast = summary.lastVoicingPractice;
  const voicingEntry = voicingLast
    ? summary.progressions.find((entry) => entry.idea.id === voicingLast.reference.ideaId && entry.block.id === voicingLast.reference.blockId)
    : undefined;
  const voicingSub = voicingLast
    ? ["前回", voicingEntry ? `${progressionName(voicingEntry.idea, voicingEntry.block)} ・` : undefined, formatWhen(Date.parse(voicingLast.at), now, false)].filter(Boolean).join(" ")
    : undefined;
  const week = Array.from({ length: 7 }, (_, index) =>
    Object.values(summary.practiceWeek).some(days => days[index]));
  const countedSub = (kind: PracticeKind) => {
    const count = summary.activity.today[kind];
    if (count) return `今日 ${count} 回`;
    const last = summary.lastPractised[kind];
    return last ? `前回 ${formatWhen(last, now, false)}` : "今日はまだ";
  };
  return (
    <section aria-label="練習" className="lv-home-panel lv-home-practice">
      <div className="lv-home-head">
        <span className="lv-home-title">この 7 日</span>
        <span className="lv-home-hint">{week.filter(Boolean).length} 日</span><LinerCode>02 / SESSIONS</LinerCode>
      </div>
      <div className="lv-home-sessions" aria-hidden="true">
        {week.map((done, index) => <i key={index} data-done={done} />)}
      </div>
      <PracticeRow kind="chord-dojo" title="Chord Dojo" sub={countedSub("chord-dojo")} week={summary.practiceWeek["chord-dojo"]} onOpen={openChordDojo} />
      <PracticeRow kind="voicing-loop" title="Voicing Loop" sub={voicingSub} week={summary.practiceWeek["voicing-loop"]} onOpen={openVoicingLoopHome} />
      {bassPracticeAvailable ? (
        <div data-testid="bass-practice-home-card">
          <PracticeRow kind="bass-practice" title="Bass Practice" sub={countedSub("bass-practice")} week={summary.practiceWeek["bass-practice"]} onOpen={openBassPractice} />
        </div>
      ) : null}
    </section>
  );
}

/** One practice row (P23-09 P1/P2): name, 「前回 …」 or today's count, and the last 7 days (oldest left, today right). */
function PracticeRow({ kind, title, sub, week, onOpen }: {
  kind: PracticeWeekKind;
  title: string;
  sub?: string;
  week: readonly boolean[];
  onOpen: () => void;
}) {
  const days = week.filter(Boolean).length;
  return (
    <button type="button" className="lv-home-practice-row w-full" onClick={onOpen} data-practice-kind={kind} data-testid="home-practice-row">
      <span className="lv-home-practice-icon" data-kind={kind}>
        <span aria-hidden="true">{kind === "chord-dojo" ? "A1" : kind === "voicing-loop" ? "A2" : "A3"}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14px] font-semibold">{title}</span>
        {sub ? <TruncText className="truncate text-[12px] text-[var(--lv-text-muted)]" text={sub} /> : null}
      </span>
      <span className="lv-home-week" data-testid="home-practice-week">
        <span className="sr-only">この 7 日で {days} 日</span>
        {week.map((practised, index) => <i key={index} aria-hidden="true" data-practised={practised} />)}
      </span>
    </button>
  );
}

type DrawerTab = "opened" | "keys";

function DrawerPanel({ tab, onTab, summary, sound, chooseRecord, openProgression, openVault, onPlaybackError }: {
  tab: DrawerTab;
  onTab: (tab: DrawerTab) => void;
  chooseRecord: ((item: HomeProgression) => void) | undefined;
  summary: HomeSummary;
  sound: PreviewSound;
  openProgression: (ideaId: string, blockId: string) => void;
  openVault: (keyCell?: string) => void;
  onPlaybackError: (error: unknown) => void;
}) {
  const top = summary.topOpened;
  const most = Math.max(1, ...top.map((entry) => entry.count));
  return (
    <section aria-label="自分の引き出し" className="lv-home-panel lv-home-drawer">
      <div className="lv-home-head">
        <span className="lv-home-title">自分の引き出し</span>
        <span className="flex-1" />
        <SegmentedControl<DrawerTab>
          label="自分の引き出し"
          value={tab}
          onChange={onTab}
          options={[{ value: "opened", label: "よく開く" }, { value: "keys", label: "キーで聴く" }]}
        />
      </div>
      {tab === "opened" ? (
        <div className="lv-home-drawer-body" data-testid="home-drawer-opened">
          <span className="lv-home-hint">この 1 週間でよく開いた進行</span>
          {top.length ? top.map(({ progression, count }, index) => (
            <div key={progression.id} className="lv-home-ranked-line">
              <button
                type="button"
                className="lv-home-rank"
                data-testid="home-top-opened-row"
                onClick={() => openProgression(progression.idea.id, progression.block.id)}
              >
                <span className="lv-home-rank-no">{index + 1}</span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[14px] font-semibold">{progressionName(progression.idea, progression.block)}</span>
                  <span className="lv-home-rank-chords">
                    {progression.block.chords.slice(0, 4).map((event, chordIndex) => (
                      <span key={event.eventId ?? chordIndex}>{displayChordLabel(event.chord.label)}</span>
                    ))}
                  </span>
                </span>
                <span className="lv-home-rank-bar" aria-hidden="true"><i style={{ width: `${Math.round((count / most) * 100)}%` }} /></span>
                <span className="lv-home-mono text-[12px] text-[var(--lv-text-secondary)]">{count} 回</span>
              </button>
              {chooseRecord ? (
                <Button type="button" variant="neutral" size="sm" aria-label={`棚で選ぶ：${progressionName(progression.idea, progression.block)}`}
                  onClick={() => chooseRecord(progression)}>棚で選ぶ</Button>
              ) : null}
            </div>
          )) : <p className="lv-home-empty">今週はまだ開いていません</p>}
        </div>
      ) : (
        <KeyDrawer progressions={summary.progressions} sound={sound} openVault={openVault} onPlaybackError={onPlaybackError} />
      )}
    </section>
  );
}

const WHEEL_SLOTS = Array.from({ length: 12 }, (_, slot) => slot);

/** 「キーで聴く」 (D3–D6): the wheel, the chosen key's progressions (▶ plays one), and the way to the rest in the Vault. */
function KeyDrawer({ progressions, sound, openVault, onPlaybackError, listenDialog = false }: {
  progressions: HomeProgression[];
  listenDialog?: boolean;
  sound: PreviewSound;
  openVault: (keyCell?: string) => void;
  onPlaybackError: (error: unknown) => void;
}) {
  const wheel = useMemo(() => keyWheel(progressions), [progressions]);
  const [chosen, setChosen] = useState(() => initialKey(wheel));
  const { mode, slot } = chosen;
  const entries = wheel[mode][slot]!;
  const name = WHEEL_NAMES[mode][slot]!;
  const choose = (next: { mode: KeyMode; slot: number }) => {
    const source = playbackController.getState().source;
    if (listenDialog && source?.kind === "home" && source.id?.startsWith("key:")) playbackController.stop();
    setChosen(next);
  };
  return (
    <div className="lv-home-keys" data-testid="home-drawer-keys">
      <div className="lv-home-wheel">
        <KeyWheelSvg
          wheel={wheel}
          mode={mode}
          slot={slot}
          onPick={(next) => choose({ mode, slot: next })}
          onToggleMode={() => choose({ mode: mode === "major" ? "minor" : "major", slot })}
        />
        <span className="lv-home-legend" aria-hidden="true"><i /><i /><i />濃いほど多い</span>
      </div>
      <div className="lv-home-keys-side">
        <p className="lv-home-hint" data-testid="home-key-count">
          {entries.length ? `${name} ${MODE_NAMES[mode]}の進行 ・ ${entries.length} 件` : `${name} ${MODE_NAMES[mode]}`}
        </p>
        {entries.length ? entries.slice(0, 3).map((entry) => (
          <TimelinePlayButton
            key={entry.id}
            source={{ kind: "home", id: `key:${entry.id}` }}
            block={entry.block}
            idea={entry.idea}
            sound={sound}
            className="lv-home-key-row"
            playLabel={`${progressionName(entry.idea, entry.block)} を試聴`}
            onError={onPlaybackError}
          >
            <span className={listenDialog ? "lv-home-key-dialog-track" : "truncate text-left text-[13px] font-semibold"}>
              {listenDialog && entry.block.tags.includes(SAMPLE_PROGRESSION_TAG)
                ? (SAMPLE_PROGRESSIONS.find((sample) => sample.title === progressionName(entry.idea, entry.block))?.name ?? progressionName(entry.idea, entry.block))
                : progressionName(entry.idea, entry.block)}
            </span>
            <span className="text-[12px] text-[var(--lv-text-muted)]">{progressionBars(entry.block)}小節</span>
          </TimelinePlayButton>
        )) : <p className="lv-home-empty">このキーの進行はまだありません。</p>}
        {entries.length > 3 ? (
          <button type="button" className="lv-home-link self-end" onClick={() => openVault(keyCellOf(progressionKey(entries[0]!.idea, entries[0]!.block)))}>
            ほか {entries.length - 3} 件を Deck で見る<Glyph d={CHEVRON} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The wheel: 12 keys on the circle of fifths; the middle names the chosen key and switches メジャー ⇄ マイナー. */
function KeyWheelSvg({ wheel, mode, slot, onPick, onToggleMode }: {
  wheel: KeyWheel;
  mode: KeyMode;
  slot: number;
  onPick: (slot: number) => void;
  onToggleMode: () => void;
}) {
  const counts = wheel[mode].map((entries) => entries.length);
  const most = Math.max(1, ...counts);
  const point = (radius: number, angle: number) => `${75 + radius * Math.cos(angle)},${75 + radius * Math.sin(angle)}`;
  return (
    <svg viewBox="0 0 150 150" width="150" height="150" className="lv-home-wheel-svg" role="group" aria-label="キーごとの進行の数">
      {WHEEL_SLOTS.map((index) => {
        const from = ((index * 30 - 105) * Math.PI) / 180;
        const to = ((index * 30 - 75) * Math.PI) / 180;
        const middle = (from + to) / 2;
        const count = counts[index]!;
        const selected = index === slot;
        const label = WHEEL_NAMES[mode][index]!;
        const pick = () => onPick(index);
        return (
          <g
            key={index}
            role="button"
            tabIndex={0}
            aria-label={`${label} ${MODE_NAMES[mode]}・${count} 件`}
            aria-pressed={selected}
            className="lv-home-wheel-key"
            data-key-slot={index}
            data-count={count}
            data-selected={selected}
            onClick={pick}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              pick();
            }}
          >
            <path
              d={`M${point(72, from)}A72,72 0 0 1 ${point(72, to)}L${point(40, to)}A40,40 0 0 0 ${point(40, from)}Z`}
              style={selected || !count ? undefined : { fill: `rgb(66 216 198 / ${Math.round((0.22 + 0.58 * (count / most)) * 100)}%)` }}
            />
            <text x={75 + 56 * Math.cos(middle)} y={75 + 56 * Math.sin(middle) + 4} textAnchor="middle">{label}</text>
          </g>
        );
      })}
      <g
        role="button"
        tabIndex={0}
        className="lv-home-wheel-center"
        aria-label={`${MODE_NAMES[mode === "major" ? "minor" : "major"]}に切り替える`}
        onClick={onToggleMode}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          onToggleMode();
        }}
      >
        <title>{`${MODE_NAMES[mode === "major" ? "minor" : "major"]}に切り替える`}</title>
        <circle cx="75" cy="75" r="37" />
        <text x="75" y="76" textAnchor="middle" className="lv-home-wheel-name">{WHEEL_NAMES[mode][slot]}</text>
        <text x="75" y="91" textAnchor="middle" className="lv-home-wheel-mode">{MODE_NAMES[mode]}</text>
        <text x="75" y="104" textAnchor="middle" className="lv-home-wheel-swap">⇄</text>
      </g>
    </svg>
  );
}

function RecentRow({ entry, now, sound, onOpen, onPractice, onPlaybackError }: {
  entry: HomeProgression;
  now: Date;
  sound: PreviewSound;
  onOpen: () => void;
  onPractice: () => void;
  onPlaybackError: (error: unknown) => void;
}) {
  const { idea, block } = entry;
  return (
    <div className="lv-home-recent-row" data-testid="home-recent-row" onClick={onOpen}>
      <span onClick={(event) => event.stopPropagation()}>
        <TimelinePlayButton
          source={{ kind: "home", id: `recent:${entry.id}` }}
          block={block}
          idea={idea}
          sound={sound}
          className="lv-home-round-play"
          playLabel={`${progressionName(idea, block)} を試聴`}
          onError={onPlaybackError}
        />
      </span>
      <button type="button" className="lv-home-recent-name" onClick={(event) => { event.stopPropagation(); onOpen(); }}>
        <span className="truncate text-[14px] font-semibold">{progressionName(idea, block)}</span>
        <span className="truncate text-[12px] text-[var(--lv-text-muted)]">
          <i className="lv-home-src-mark" data-source={progressionSourceKind(block)}>{progressionSourceLabels[progressionSourceKind(block)]}</i>
          {[keyLabel(progressionKey(idea, block)), `${progressionBars(block)}小節`, formatWhen(entry.touchedAt, now, false)].join(" ・ ")}
        </span>
      </button>
      <span className="lv-home-recent-chips">
        {block.chords.slice(0, 4).map((event, index) => (
          <RecentChord key={event.eventId ?? index} entry={entry} index={index} sound={sound} onPlaybackError={onPlaybackError} />
        ))}
      </span>
      <span className="lv-home-recent-actions" onClick={(event) => event.stopPropagation()}>
        <Button variant="neutral" size="sm" className="!min-h-[30px]" onClick={onPractice}>練習</Button>
      </span>
    </div>
  );
}

function ProgressionMeta({ idea, block, bars, className = "", inline = false }: {
  idea: SongIdea;
  block: SavedProgressionBlock;
  bars: number;
  className?: string;
  inline?: boolean;
}) {
  const bpm = progressionBpm(idea, block);
  const items = [keyLabel(progressionKey(idea, block)), bpm ? `BPM ${bpm}` : "BPM なし", `${bars}小節`];
  if (inline) return <span className={`lv-home-meta-inline ${className}`}>{items.join(" ・ ")}</span>;
  return (
    <div className={`lv-home-meta ${className}`}>
      {items.map((item, index) => <span key={index} className={index ? "lv-home-mono" : undefined}>{item}</span>)}
    </div>
  );
}

function TimelinePlayButton({ source, block, idea, sound, className, playLabel = "試聴", showLabel = false, iconSize = 16, onError, children }: {
  source: PlayingSource;
  block: SavedProgressionBlock;
  idea: SongIdea;
  sound: PreviewSound;
  className: string;
  playLabel?: string;
  showLabel?: boolean;
  iconSize?: number;
  onError: (error: unknown) => void;
  children?: ReactNode;
}) {
  const playback = usePlaybackState();
  const active = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  const label = active ? "停止" : playLabel;
  // V411-01 §1-2: the round buttons carry the shared hover chip; a button with words drops the native title.
  const round = !showLabel && !children;
  return (
    <button
      type="button"
      className={`${className}${round ? " lv-tip-host" : ""}`}
      aria-label={label}
      aria-pressed={active}
      aria-busy={active && playback.status === "starting"}
      data-stopping={active ? "true" : undefined}
      onClick={() => void playbackController.toggle(source, {
        type: "timeline",
        timeline: block.chords,
        bpm: progressionBpm(idea, block),
        sound,
        beatsPerBar: beatsPerBar(block.timeSignature),
        explicitMidiNotesByEventId: resolveTimelineVoicings(block.chords, Boolean(block.textSource)),
      }).catch(onError)}
    >
      {round ? <HoverTip placement="top">{label}</HoverTip> : null}
      {children ? <span className="lv-home-key-play">{active ? <StopFilledIcon size={iconSize} /> : <PlayFilledIcon size={iconSize} />}</span> : active ? <StopFilledIcon size={iconSize} /> : <PlayFilledIcon size={iconSize} />}
      {showLabel ? <span>{active ? "停止" : "試聴"}</span> : null}
      {children}
    </button>
  );
}

/** V411-01 §1-2: three quiet bars beside 今日のループ's name while it sounds; shaped still under reduced motion. */
function HomeEqualizer() {
  return (
    <span aria-hidden="true" className="lv-home-eq" data-testid="home-loop-eq">
      <i /><i /><i />
    </span>
  );
}

/** One cell per bar with the indexes of the chords that start in it (empty = held over). */
function barCells(block: SavedProgressionBlock, limit: number): { bar: number; chords: number[] }[] {
  if (!block.chords.length) return [];
  const first = Math.min(...block.chords.map((item) => item.bar));
  const count = Math.min(limit, Math.max(1, progressionBars(block)));
  return Array.from({ length: count }, (_, offset) => {
    const bar = first + offset;
    return { bar, chords: block.chords.flatMap((item, index) => item.bar === bar ? [index] : []) };
  });
}