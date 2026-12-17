/** V420-CD: one pack's practice (CD 04): stages 1–5, the lane, the band and the keyboard guides. */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { GUIDE_HAND_COLORS } from "../../components/music-keyboard/handColors";
import type { PreviewSound } from "../../audio/chordPreview";
import { PracticeKeyboard } from "../../components/practice/PracticeKeyboard";
import { Button, HoverTip } from "../../components/ui";
import type { NotificationTone } from "../../components/notifications";
import { ToneDrillAudio } from "../../features/custom-drill/application/drillAudio";
import { subscribeDrillNotes } from "../../features/custom-drill/application/drillInput";
import { DrillRunner } from "../../features/custom-drill/application/drillRunner";
import { beatsPerBarOf, chordIndexAtSlot, SLOT_LABEL, type ReadChart } from "../../domain/customDrill/chart";
import type { DrillLapResult, DrillMark } from "../../domain/customDrill/judge";
import { noteName, parseDrillKey } from "../../domain/customDrill/notes";
import { degreeOf } from "../../domain/harmony/degrees";
import { displayDegreeLabel } from "../../ui/chordText";
import {
  drillListState, isStageOpen, lapOutcome, nextStage, EMPTY_PROGRESS,
  type DrillEntry, type DrillLapSummary, type DrillProgress,
} from "../../domain/customDrill/progress";
import type { CustomDrillFile, CustomDrillRepository } from "../../domain/customDrill/records";
import { DRILL_RULES, practiceTempo } from "../../domain/customDrill/rules";
import { buildDrillTimeline, isSilentBar, otherKeyShift, repeatForSilentStage, type DrillTimeline } from "../../domain/customDrill/timeline";
import type { DrillPackV1, DrillStage } from "../../domain/customDrill/types";
import { readStoredPack } from "../../domain/customDrill/validate";
import { biasColumns, failReason, resultCopyText, resultSentence, resultTiles, signedMs } from "../../domain/customDrill/result";
import { weakLoopOf, type WeakLoop } from "../../domain/customDrill/weakLoop";
import { SELF_PACED_START, selfPacedSummary, shiftedDrillKey } from "../../domain/customDrill/sequenceStage";
import { stepSelfPaced, type SelfPacedState } from "../../domain/customDrill/judge";
import { keyPrefersFlats } from "../../domain/customDrill/notes";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import { readDrillChart } from "../../domain/customDrill/chart";
import { ChartCards, DrillLane, type LaneMark } from "./DrillLane";
import { SequenceLane } from "./SequenceLane";
import { VaultProgressionMenu } from "./VaultProgressionMenu";
import { lapTargets, publishDrillProbe } from "./drillProbe";
import { CIRCLED, STAGE_NAMES, stageHint, stageTitle } from "./drillLabels";
import { StageSteps } from "../../components/practice/StageSteps";

export interface DrillStageScreenProps {
  readonly entry: DrillEntry;
  readonly file: CustomDrillFile;
  readonly repository: CustomDrillRepository;
  readonly sound: PreviewSound;
  readonly connected: boolean;
  readonly setToast: (message?: string, tone?: NotificationTone) => void;
  readonly onBack: () => void;
  readonly onFile: (file: CustomDrillFile) => void;
  /** CD-3: the Vault's progressions the chart can be swapped to (the App passes them). */
  readonly vaultProgressions?: readonly DrillVaultProgression[];
}

interface Band { readonly passed: boolean; readonly title: string; readonly detail?: string; readonly nextStage?: DrillStage }

/** The lap the result screen shows (the latest one). */
interface LapView {
  readonly result: DrillLapResult;
  readonly band: Band;
  readonly stage: DrillStage;
  readonly bpm: number;
  readonly free: boolean;
  readonly swappedTitle?: string;
  readonly pack: DrillPackV1;
  readonly chartBars: number;
  /** Bars in the lap (a stage-5 repeat has more than the chart). */
  readonly lapBars: number;
  /** True for the weak-spot loop (the result screen is not shown for it). */
  readonly weak?: boolean;
}

interface WeakState { readonly loop: WeakLoop; readonly stage: DrillStage }

/** V420-REL 1-2b: the words under the stage row (the circled number is the stage's own title). */
function stageNote(kind: "comping" | "sequence", stage: DrillStage, key: string, shifted: string): string {
  if (stage === 1) return "お手本を最後まで聴くと、② へ進めます";
  if (kind === "sequence") {
    if (stage === 2) return "正しい音を押すと次へ進みます ・ 間違い 2 回まで ・ 2 周続けて合格すると ③ へ進めます";
    if (stage === 3) return "目標の 70% ・ 音名と鍵盤の見本 ・ 2 周続けて合格すると ④ へ進めます";
    if (stage === 4) return "音名だけ。鍵盤の見本は出ません ・ 2 周続けて合格すると ⑤ へ進めます";
    const from = parseDrillKey(key)?.label ?? key;
    const to = parseDrillKey(shifted)?.label ?? shifted;
    return `${from} → ${to}。コード名だけ ・ 2 周続けて合格でクリア`;
  }
  if (stage === 2) return "最初のコードだけ・鍵盤の見本あり ・ 2 周続けて合格すると ③ へ進めます";
  if (stage === 3) return "目標の 70% ・ 鍵盤の見本あり ・ 2 周続けて合格すると ④ へ進めます";
  if (stage === 4) return "鍵盤の見本なし ・ 2 周続けて合格すると ⑤ へ進めます";
  return "2 小節鳴って 2 小節消えます。消えている小節だけを数えます ・ 2 周続けて合格でクリア";
}


/** The moved key of stage 5 (a sequence pack only). */
const stage5Key = (pack: DrillPackV1): string => (pack.kind === "sequence" ? shiftedDrillKey(pack.key, otherKeyShift(pack)) : pack.key);

/** The note-name spelling: the moved key's when stage 5 moves the line. */
function flatsFor(key: string, transposed: boolean): boolean {
  const parsed = parseDrillKey(transposed ? shiftedDrillKey(key, 5) : key);
  return parsed ? keyPrefersFlats(parsed) : false;
}

export function DrillStageScreen({ entry, file, repository, sound, connected, setToast, onBack, onFile, vaultProgressions = [] }: DrillStageScreenProps) {
  const pack = entry.pack;
  const baseChart = useMemo(() => readStoredPack(pack), [pack]);
  const [stage, setStage] = useState<DrillStage>(() => nextStage(entry.progress));
  const [free, setFree] = useState(false);
  const [freeBpm, setFreeBpm] = useState(() => pack.bpm);
  const [running, setRunning] = useState(false);
  const [band, setBand] = useState<Band>();
  const [positionMs, setPositionMs] = useState(0);
  const [guide, setGuide] = useState<{ readonly right: readonly number[]; readonly left: readonly number[] }>({ right: [], left: [] });
  const [swapped, setSwapped] = useState<DrillVaultProgression>();
  const [swapOpen, setSwapOpen] = useState(false);
  const swapOrigin = useRef<HTMLButtonElement>(null);
  const swapMenuId = useId();
  const [weak, setWeak] = useState<WeakState>();
  const [weakStreak, setWeakStreak] = useState(0);
  const weakStreakRef = useRef(0);
  // V420-CD-4: sequence stage 2 (self-paced) is not a run: it walks the line note by note.
  const [selfRunning, setSelfRunning] = useState(false);
  const [selfState, setSelfState] = useState<SelfPacedState>(SELF_PACED_START);
  const selfRef = useRef<SelfPacedState>(SELF_PACED_START);
  const selfTimerRef = useRef<number>();
  const [resultView, setResultView] = useState<LapView>();
  // V430-FIX1d §1: which 8 cards the practice screen shows while it is not playing.
  const [cardPage, setCardPage] = useState(0);
  const runnerRef = useRef<DrillRunner>();
  const audioRef = useRef<ToneDrillAudio>();
  const frameRef = useRef<number>();
  const guideKeyRef = useRef("");
  const lapRef = useRef<LapView>();
  // The run's callbacks outlive a render: the freshest file (a lap just recorded) is read from here.
  const fileRef = useRef(file);
  fileRef.current = file;

  const swappedChart = useMemo(() => {
    if (!swapped) return undefined;
    const read = readDrillChart(swapped.chart, pack.timeSignature, pack.slotsPerBeat, { minBars: 1, maxBars: 16 });
    return read.ok === false ? undefined : read;
  }, [swapped, pack]);
  // A swapped progression brings its own chords: the pack's written right hands stay behind.
  const activePack = useMemo<DrillPackV1>(() => (swapped && pack.kind === "comping"
    ? { ...pack, key: swapped.key ?? pack.key, voicings: undefined }
    : pack), [swapped, pack]);
  const activeStage = weak ? weak.stage : stage;
  const activeFree = weak ? false : free;
  const isSequence = pack.kind === "sequence";
  const tempo = weak ? weak.loop.bpm : free ? freeBpm : stage === 1 || stage === 4 || stage === 5 || (isSequence && stage === 2) ? pack.bpm : practiceTempo(pack.bpm);
  const activeChart: ReadChart | undefined = weak ? weak.loop.chart : swapped ? swappedChart : baseChart;
  const chartPack = weak ? weak.loop.pack : activePack;
  const shiftedKey = stage5Key(chartPack);
  const activeIsSequence = chartPack.kind === "sequence";
  const timeline = useMemo(() => {
    if (!activeChart) return undefined;
    const transpose = activeIsSequence && activeStage === 5 && !activeFree ? otherKeyShift(chartPack) : undefined;
    const options = activeIsSequence
      ? { bpm: tempo, ...(transpose === undefined ? {} : { transpose }) }
      : activeStage === 2
        ? { bpm: tempo, singleChord: true }
        : activeStage === 5
          ? { bpm: tempo, repeat: repeatForSilentStage(activeChart.bars) }
          : { bpm: tempo };
    return buildDrillTimeline(chartPack, activeChart, options);
  }, [activeChart, chartPack, activeStage, tempo, activeIsSequence, activeFree]);

  const stop = useCallback(() => {
    runnerRef.current?.stop();
    runnerRef.current = undefined;
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
    frameRef.current = undefined;
    if (selfTimerRef.current !== undefined) window.clearTimeout(selfTimerRef.current);
    selfTimerRef.current = undefined;
    setSelfRunning(false);
    setRunning(false);
  }, []);

  /** The run ended (the 止める button or a passed stage): the lap's result takes the practice over. */
  const endRun = useCallback(() => {
    stop();
    const lap = lapRef.current;
    if (!lap) return;
    lapRef.current = undefined;
    if (!lap.weak) setResultView(lap);
  }, [stop]);

  useEffect(() => () => { stop(); audioRef.current?.dispose(); }, [stop]);

  useEffect(() => {
    setStage(nextStage(entry.progress)); setBand(undefined); setFree(false); setFreeBpm(pack.bpm);
    setSwapped(undefined); setWeak(undefined); setWeakStreak(0); setResultView(undefined); lapRef.current = undefined;
  }, [entry.id, pack.bpm]);

  useEffect(() => {
    if (!running) return;
    let last = 0;
    const tick = () => {
      const position = runnerRef.current?.position();
      if (position && position.elapsedMs >= 0) {
        const now = Math.round(position.elapsedMs / 50) * 50;
        if (now !== last) { last = now; setPositionMs(position.elapsedMs); }
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => { if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current); };
  }, [running]);

  // Stage 1–3: the guide is the next target of each hand; it changes only when that target changes.
  useEffect(() => {
    if (!timeline || activeStage > 3) return;
    if (activeIsSequence) return;
    const elapsed = running ? positionMs : 0;
    const nextOf = (hand: "rh" | "lh") => {
      const list = timeline.targets.filter((target) => target.hand === hand);
      if (!list.length) return undefined;
      return list.find((target) => target.atMs + timeline.slotMs / 2 >= elapsed) ?? list[0];
    };
    const right = nextOf("rh");
    const left = nextOf("lh");
    const slot = Math.floor(elapsed / timeline.slotMs);
    const chordIndex = activeChart ? chordIndexAtSlot(timeline.chords, slot) : 0;
    const voicing = timeline.voicings[chordIndex];
    const rightNotes = right
      ? right.expect.kind === "chord" ? right.expect.model : right.expect.kind === "pc" ? [right.expect.model] : [right.expect.pitch]
      : [];
    const leftNotes = left
      ? left.expect.kind === "chord" ? left.expect.model : left.expect.kind === "pc" ? [left.expect.model] : [left.expect.pitch]
      : voicing ? [voicing.bass] : [];
    const key = `${right?.index ?? -1}/${left?.index ?? -1}/${left ? "t" : `b${voicing?.bass ?? -1}`}`;
    if (key === guideKeyRef.current) return;
    guideKeyRef.current = key;
    setGuide({ right: rightNotes, left: leftNotes });
  }, [timeline, activeStage, running, positionMs, activeChart]);

  const lanePack = chartPack.kind === "comping" ? chartPack : undefined;
  const seqPack = chartPack.kind === "sequence" ? chartPack : undefined;
  if (!activeChart || (!lanePack && !seqPack) || !timeline) {
    return <section className="dojo hl cd" data-testid="cd-stage-read-error">
      <div className="cd-stage-return">
        <button type="button" className="cd-back" onClick={() => { stop(); onBack(); }}>
          <span aria-hidden="true">‹ </span>一覧へ戻る
        </button>
      </div>
      <p role="alert" className="hl-muted">このドリルを読めません</p>
    </section>;
  }

  const progress = entry.progress;
  const todayState = drillListState(progress, new Date());
  const tomorrow = todayState === "tomorrow";
  const marks: readonly LaneMark[] = running && runnerRef.current
    ? runnerRef.current.liveMarks().map((mark: DrillMark) => ({ bar: mark.bar, slotInBar: mark.slotInBar, kind: mark.kind, hand: mark.hand === "lh" ? "lh" : "rh", wrong: !mark.pitchOk && mark.kind !== "miss" && mark.kind !== "extra" }))
    : [];
  // A single line's self-paced chart follows its note cursor, not the timed runner.
  const activeSlot = selfRunning ? timeline.targets[selfState.position] : undefined;
  const slot = activeSlot
    ? activeSlot.bar * timeline.slotsPerBar + activeSlot.slotInBar
    : Math.floor(positionMs / timeline.slotMs);
  const barInLap = Math.floor(slot / timeline.slotsPerBar);
  const chordIndex = chordIndexAtSlot(timeline.chords, slot);
  // Stage 2 plays the chart's first chord only: the cards, "now" and "next" show that one chord.
  const shownChords = seqPack ? timeline.chords : activeStage === 2 ? activeChart.chords.slice(0, 1) : activeChart.chords;
  const shownBars = !seqPack && activeStage === 2 ? 1 : activeChart.bars;
  const shownVoicings = timeline.voicings.slice(0, shownChords.length);
  const shownIndex = chordIndex % shownChords.length;
  const nextShown = (shownIndex + 1) % shownChords.length;
  // V430-FIX1d §1: the cards come 8 at a time. While playing, the page follows the current card; before the
  // start and after a stop the arrows turn the pages. Starting, changing the stage or swapping goes back to the
  // first page.
  const playingNow = running || selfRunning;
  const pagedCards = shownChords.length > 8;
  const cardPageCount = Math.max(1, Math.ceil(shownChords.length / 8));
  const stoppedPage = Math.min(cardPage, cardPageCount - 1);
  const shownPage = playingNow ? Math.min(cardPageCount - 1, Math.floor(shownIndex / 8)) : stoppedPage;
  const pageStart = pagedCards ? shownPage * 8 : 0;
  // A stage change or another progression starts again at the first page.
  useEffect(() => { setCardPage(0); }, [activeStage, swapped]);
  const currentBar = barInLap % activeChart.bars;
  const laneBar = lanePack ? barInLap % lanePack.pattern.rh.length : barInLap;
  const slotInBar = slot % timeline.slotsPerBar;
  const streak = progress.streakStage === activeStage ? progress.streak : 0;
  const guideVisible = seqPack ? (activeStage === 2 || activeStage === 3) && !activeFree : activeStage <= 3 && !activeFree;
  // Keep the visible ribbon, bar window and shared keyboard on the same self-paced target.
  const guideTarget = !seqPack ? undefined
    : selfRunning ? activeSlot
      : running && activeStage === 3 ? timeline.targets.find((target) => target.atMs + timeline.slotMs / 2 >= positionMs) ?? timeline.targets[0]
        : timeline.targets[0];
  const sequenceGuidePitch = guideVisible && guideTarget?.expect.kind === "pitch" ? guideTarget.expect.pitch : undefined;
  const selfPacedBar = selfRunning ? activeSlot?.bar : undefined;
  const sequenceHandLabel = seqPack?.hand === "lh" ? "左手" : "右手";
  const shownGuide = seqPack
    ? {
      right: seqPack.hand === "rh" && guideTarget && guideTarget.expect.kind === "pitch" ? [guideTarget.expect.pitch] : [],
      left: seqPack.hand === "lh" && guideTarget && guideTarget.expect.kind === "pitch" ? [guideTarget.expect.pitch] : [],
    }
    : guide;
  const degreeText = (index: number) => displayDegreeLabel(degreeOf(shownChords[index]?.chord ?? shownChords[0]!.chord, chartPack.key)?.label ?? "");
  const canSwap = pack.kind === "comping" && !weak && !running && stage >= 3 && stage <= 5;
  const swapItems = useMemo(() => vaultProgressions.filter((progression) => progression.timeSignature === pack.timeSignature
    && readDrillChart(progression.chart, pack.timeSignature, pack.slotsPerBeat, { minBars: 1, maxBars: 16 }).ok !== false), [vaultProgressions, pack]);

  const bandFor = (summary: DrillLapSummary, outcome: ReturnType<typeof lapOutcome>, before: DrillProgress, after: DrillProgress): Band => {
    const kind = chartPack.kind;
    if (!summary.passed) return { passed: false, title: "今回は不合格", detail: failReason(summary) };
    if (outcome === "cleared") return { passed: true, title: "クリア", detail: "5 つの段階を全部終えました。明日以降、一覧に「翌日に確かめる」が出ます" };
    if (outcome === "checked") return { passed: true, title: "確かめました", detail: "このドリルはクリアのままです" };
    if (outcome === "stage-passed") {
      if (summary.stage === 5) return { passed: true, title: "2 周続けて合格しました", detail: "このドリルはクリアのままです" };
      const next = Math.min(5, summary.stage + 1) as DrillStage;
      return { passed: true, title: "2 周続けて合格しました", detail: `次は ${stageTitle(kind, next)}（${stageHint(chartPack, next)}）`, nextStage: next };
    }
    void before;
    void after;
    if (summary.stage === 5) return { passed: true, title: "合格", detail: "あと 1 周続けて合格するとクリアです" };
    const next = Math.min(5, summary.stage + 1) as DrillStage;
    return { passed: true, title: "合格", detail: `あと 1 周続けて合格すると、${stageTitle(kind, next)} へ進めます` };
  };

  const summaryOf = (result: DrillLapResult, lapStage: DrillStage): DrillLapSummary => ({
    stage: lapStage, at: new Date().toISOString(), passed: result.passed, timingRatio: result.timingRatio, pitchRatio: result.pitchRatio,
    meanDeviationMs: result.meanDeviationMs, sdMs: result.sdMs, misses: result.misses, extras: result.extras,
  });

  const remember = (result: DrillLapResult, lapBand: Band, lapStage: DrillStage, lapBpm: number, lapFree: boolean, lapSwapped: boolean, lapBars: number, weakLap = false) => {
    lapRef.current = {
      result, band: lapBand, stage: lapStage, bpm: lapBpm, free: lapFree, pack: chartPack,
      chartBars: activeChart!.bars, lapBars, ...(lapSwapped && swapped ? { swappedTitle: swapped.title } : {}), ...(weakLap ? { weak: true } : {}),
    };
  };

  const startListening = async () => {
    if (!timeline) return;
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    const audio = new ToneDrillAudio();
    audioRef.current = audio;
    const runner = new DrillRunner({
      audio,
      subscribe: (onNote) => subscribeDrillNotes(onNote),
      run: { timeline, countInBeats: 0, laps: 1, sounds: new Set(["rh", "lh", "line", "pad"]), clickInBar: () => true, sound },
      onDone: () => {
        setRunning(false);
        runnerRef.current = undefined;
        void repository.recordListened(entry.id).then((next) => {
          onFile(next);
          setBand({ passed: true, title: "お手本を聴きました", detail: `次は ${stageTitle(pack.kind, 2)}（${stageHint(pack, 2)}）`, nextStage: 2 });
        }).catch((error: unknown) => setToast(error instanceof Error ? error.message : "記録できませんでした", "error"));
      },
    });
    runnerRef.current = runner;
    setRunning(true);
    try { await runner.start(); } catch { setRunning(false); setToast("鳴らせませんでした", "error"); }
  };

  interface JudgedOptions {
    readonly timeline: DrillTimeline;
    readonly stage: DrillStage;
    readonly free: boolean;
    readonly swapped: boolean;
    readonly sequence: boolean;
    readonly weakLoop?: WeakLoop;
  }

  const startJudged = async ({ timeline: runTimeline, stage: runStage, free: runFree, swapped: runSwapped, sequence: runSequence, weakLoop }: JudgedOptions) => {
    if (!connected) return;
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    const audio = new ToneDrillAudio();
    audioRef.current = audio;
    const runner = new DrillRunner({
      audio,
      subscribe: (onNote) => subscribeDrillNotes(onNote),
      run: {
        timeline: runTimeline, countInBeats: runTimeline.beatsPerBar, laps: "loop", sounds: new Set(),
        clickInBar: runStage === 5 && !runSequence ? (bar: number) => !isSilentBar(bar) : () => true, sound,
      },
      judge: { offsetMs: file.calibration?.offsetMs ?? 0, sequence: runSequence, options: runStage === 5 && !runSequence ? { countBar: isSilentBar } : undefined },
      onLap: (_lap, result) => {
        if (!result) return;
        const summary = summaryOf(result, runStage);
        if (weakLoop) {
          const next = result.passed ? weakStreakRef.current + 1 : 0;
          weakStreakRef.current = next;
          setWeakStreak(next);
          const passedBand = bandFor(summary, "lap", progress, progress);
          if (next >= DRILL_RULES.lapsToPass) {
            stop();
            setWeak(undefined);
            weakStreakRef.current = 0;
            setWeakStreak(0);
            setBand({ passed: true, title: "弱点ループを抜けました", detail: `${weakLoop.bar + 1} 小節目を 2 周続けて弾けました。${stageTitle(pack.kind, runStage)} に戻ります` });
            return;
          }
          setBand(passedBand);
          return;
        }
        if (runFree) {
          const lapBand = bandFor(summary, "lap", progress, progress);
          setBand(lapBand);
          remember(result, lapBand, runStage, runTimeline.bpm, true, runSwapped, runTimeline.bars);
          return;
        }
        const before = fileRef.current.entries[entry.id]?.progress ?? EMPTY_PROGRESS;
        if (runSwapped) {
          // A swapped progression records nothing but the stage-5 next-day check (requirements §3.3).
          if (runStage === 5) {
            void repository.recordSwappedCheck(entry.id, summary).then((next) => {
              onFile(next);
              const after = next.entries[entry.id]?.progress ?? before;
              const checked = Boolean(after.checkedAt && !before.checkedAt);
              const lapBand = checked ? { passed: true, title: "確かめました", detail: "このドリルはクリアのままです" as string | undefined } : bandFor(summary, "lap", before, before);
              setBand(lapBand);
              remember(result, lapBand, runStage, runTimeline.bpm, false, true, runTimeline.bars);
              if (checked) endRun();
            }).catch((error: unknown) => {
              setToast(error instanceof Error ? error.message : "記録できませんでした", "error");
              endRun();
            });
          } else {
            const lapBand = bandFor(summary, "lap", before, before);
            setBand(lapBand);
            remember(result, lapBand, runStage, runTimeline.bpm, false, true, runTimeline.bars);
          }
          return;
        }
        void repository.recordLap(entry.id, summary).then((next) => {
          onFile(next);
          const after = next.entries[entry.id]?.progress ?? before;
          const outcome = lapOutcome(before, after, summary);
          const lapBand = bandFor(summary, outcome, before, after);
          setBand(lapBand);
          remember(result, lapBand, runStage, runTimeline.bpm, false, false, runTimeline.bars);
          if (outcome !== "lap") endRun();
        }).catch((error: unknown) => {
          setToast(error instanceof Error ? error.message : "記録できませんでした", "error");
          endRun();
        });
      },
    });
    runnerRef.current = runner;
    setRunning(true);
    try {
      await runner.start();
      const firstLapEpochMs = runner.lapStartEpochMs(0);
      if (firstLapEpochMs !== undefined) publishDrillProbe({ kind: "lap", firstLapEpochMs, lapMs: runTimeline.lapMs, offsetMs: file.calibration?.offsetMs ?? 0, targets: lapTargets(runTimeline) });
    } catch { setRunning(false); setToast("鳴らせませんでした", "error"); }
  };

  /** V420-CD-4: sequence stage 2 — the player sets the pace; the line is walked note by note. */
  const startSelfPaced = () => {
    if (!connected || !timeline) return;
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    selfRef.current = SELF_PACED_START;
    setSelfState(SELF_PACED_START);
    setSelfRunning(true);
  };

  const finishSelfPaced = (state: SelfPacedState, targetCount: number, lapFree: boolean) => {
    selfRef.current = SELF_PACED_START;
    setSelfState(SELF_PACED_START);
    const summary = selfPacedSummary(state, targetCount, new Date().toISOString());
    const before = fileRef.current.entries[entry.id]?.progress ?? EMPTY_PROGRESS;
    const record = lapFree ? Promise.resolve(fileRef.current) : repository.recordLap(entry.id, summary);
    void record.then((next) => {
      onFile(next);
      const after = next.entries[entry.id]?.progress ?? before;
      const outcome = lapOutcome(before, after, summary);
      if (!summary.passed) {
        setBand({ passed: false, title: "今回は不合格", detail: `間違えた音が ${state.wrong} 回（2 回まで）` });
      } else {
        setBand(bandFor(summary, outcome, before, after));
      }
      if (outcome !== "lap") { stop(); return; }
      // Not through yet: another lap of the same run, after a moment.
      selfTimerRef.current = window.setTimeout(() => {
        selfTimerRef.current = undefined;
        softRestartSelfPaced();
      }, 800);
    }).catch((error: unknown) => {
      setToast(error instanceof Error ? error.message : "記録できませんでした", "error");
      stop();
    });
  };

  /** The next lap of a self-paced run: the walk starts over, the run stays on. */
  const softRestartSelfPaced = () => {
    selfRef.current = SELF_PACED_START;
    setSelfState(SELF_PACED_START);
    setSelfRunning(true);
  };

  useEffect(() => {
    if (!selfRunning || !timeline) return undefined;
    const targets = timeline.targets.map((target) => ({ pitch: target.expect.kind === "pitch" ? target.expect.pitch : -1 }));
    const unsubscribe = subscribeDrillNotes((note) => {
      if (!selfRunning) return;
      if (!timeline) return;
      const step = stepSelfPaced(timeline, selfRef.current, note.pitch);
      if (step === selfRef.current) return;
      selfRef.current = step;
      setSelfState(step);
      if (step.done) finishSelfPaced(step, targets.length, free);
    });
    return unsubscribe;
  }, [selfRunning, timeline, free]);

  const startCurrent = () => {
    setCardPage(0);
    if (stage === 1 && !free) { void startListening(); return; }
    if (!timeline) return;
    if (seqPack && stage === 2 && !free) { startSelfPaced(); return; }
    void startJudged({ timeline, stage, free, swapped: swapped !== undefined, sequence: seqPack !== undefined });
  };

  const startWeak = () => {
    setCardPage(0);
    const bar = resultView?.result.weakestBar;
    if (!connected || bar === undefined) return;
    const loop = weakLoopOf(chartPack, activeChart, bar, { singleChord: stage === 2 });
    if (!timeline) return;
    const weakTimeline = buildDrillTimeline(loop.pack, loop.chart, { bpm: loop.bpm });
    setResultView(undefined);
    setWeak({ loop, stage });
    weakStreakRef.current = 0;
    setWeakStreak(0);
    setBand(undefined);
    void startJudged({ timeline: weakTimeline, stage, free: false, swapped: false, sequence: loop.pack.kind === "sequence", weakLoop: loop });
  };

  const stopWeak = () => {
    stop();
    setWeak(undefined);
    weakStreakRef.current = 0;
    setWeakStreak(0);
    setBand(undefined);
  };

  const toggleFree = () => {
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    setFree((value) => !value);
  };

  const chooseStage = (next: DrillStage) => {
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    setWeak(undefined);
    setWeakStreak(0);
    setFree(false);
    setSwapped(next <= 2 ? undefined : swapped);
    setStage(next);
  };

  const pickSwap = (progression: DrillVaultProgression) => {
    setSwapOpen(false);
    lapRef.current = undefined;
    setResultView(undefined);
    setBand(undefined);
    stop();
    setSwapped(progression);
  };

  const clearSwap = () => {
    setSwapOpen(false);
    stop();
    setBand(undefined);
    setSwapped(undefined);
  };

  const copyResult = async () => {
    if (!resultView) return;
    try {
      await navigator.clipboard.writeText(resultCopyText({
        pack: resultView.pack, chartBars: resultView.chartBars, stage: resultView.stage, bpm: resultView.bpm,
        free: resultView.free, result: resultView.result, ...(resultView.swappedTitle ? { swappedTitle: resultView.swappedTitle } : {}),
      }));
      setToast("結果をコピーしました", "success");
    } catch {
      setToast("コピーできませんでした", "error");
    }
  };

  const phaseKey = weak ? "free" : stage === 5 ? "check" : "same-day-recall";
  // V433 U22: while the model itself is playing (stage ①), the head's right box says so, with the bar it is on.
  const modelPlaying = running && stage === 1 && !free && !weak;
  const modelBarMs = timeline.slotsPerBar * timeline.slotMs;
  const modelProgress = modelBarMs > 0 ? Math.min(100, Math.max(0, (positionMs / (modelBarMs * Math.max(1, activeChart.bars))) * 100)) : 0;

  const header = <>
    <div className="cd-stage-return">
      <button type="button" className="cd-back" onClick={() => { stop(); setWeak(undefined); setSwapped(undefined); onBack(); }}>‹ Custom Drill</button>
      <span aria-hidden="true">Custom Drill</span>
    </div>
    <header className="hl-head cd-stage-title">
      <span aria-hidden="true" className="cd-sleeve" data-kind={pack.kind}><i /></span>
      <div className="hl-head-main">
        <h1>{pack.title}</h1>
        <span className="hl-kicker">{seqPack
          ? `単音ライン · ${parseDrillKey(seqPack.key)?.label ?? seqPack.key} · ${activeChart.bars} 小節 · ${seqPack.hand === "lh" ? "左手" : "右手"}`
          : `バッキング · ${parseDrillKey(chartPack.key)?.label ?? chartPack.key} · ${activeChart.bars} 小節${swapped ? ` · 進行: ${swapped.title}` : ""}`}</span>
      </div>
      {resultView ? null : <div className="cd-play-action">
        {playingNow
          ? <button type="button" className="cd-stop" data-testid="cd-stop" onClick={() => (weak ? stopWeak() : selfRunning ? stop() : endRun())}><span aria-hidden="true">■</span> 止める</button>
          : <button type="button" className="cd-start" data-testid="cd-start" disabled={stage === 1 && !free ? false : !connected} onClick={startCurrent}><Play size={16} aria-hidden="true" />始める</button>}
      </div>}
    </header>
    <div className="hl-head-right cd-stage-steps" data-model-playing={modelPlaying || undefined}>
        {modelPlaying ? <div className="cd-model-now" data-testid="cd-model-now">
          <span className="cd-model-badge">
            <span className="cd-model-bars" aria-hidden="true"><i /><i /><i /></span>
            ① お手本を再生中
          </span>
          <span className="cd-model-bar" data-testid="cd-model-bar">{Math.min(activeChart.bars, currentBar + 1)} / {activeChart.bars} 小節 ・ 最後まで聴くと ② へ</span>
          <span className="cd-model-track" aria-hidden="true"><i style={{ width: `${modelProgress}%` }} /></span>
        </div> : <StageSteps
          label="段階"
          testId="cd-stage"
          selectedStep={stage}
          disabled={running || weak !== undefined}
          steps={([1, 2, 3, 4, 5] as const).map((n) => ({
            n,
            label: STAGE_NAMES[pack.kind][n - 1],
            state: n <= progress.passedStage ? "done" : n === stage ? "current" : !isStageOpen(progress, n) ? "locked" : "todo",
            onSelect: () => chooseStage(n),
          }))}
        />}
      </div>
    <div className="hl-keys-row hl-phase-row" data-phase={phaseKey} data-testid="cd-phase">
      {resultView ? <>
        <span className="hl-phase-tag">{stageTitle((weak ? weak.loop.pack : resultView.pack).kind, weak ? weak.stage : resultView.stage)}</span>
        <b className="hl-phase-key">{resultView.bpm} BPM</b>
        <span className="hl-keys-note">最後の 1 周の結果</span>
      </> : weak ? <>
        <span className="hl-phase-tag">弱点ループ・{weak.loop.bar + 1} 小節目</span>
        <b className="hl-phase-key">{weak.loop.bpm} BPM</b>
        <span className="hl-keys-note">記録しません ・ 2 周続けて合格で戻ります</span>
        <span className="hl-miss-count">連続 <b>{weakStreak}</b> / 2 周</span>
      </> : free ? <>
        <span className="hl-phase-tag">自由練習・記録しません</span>
        <span className="cd-tempo">
          <button type="button" aria-label="テンポを下げる" disabled={running} onClick={() => setFreeBpm((value) => Math.max(DRILL_RULES.minBpm, value - 5))}>−</button>
          <b>{freeBpm} BPM</b>
          <button type="button" aria-label="テンポを上げる" disabled={running} onClick={() => setFreeBpm((value) => Math.min(DRILL_RULES.maxBpm, value + 5))}>＋</button>
        </span>
        <span className="hl-keys-note">{stageTitle(pack.kind, stage)} の形で、好きなテンポで弾けます</span>
      </> : swapped ? <>
        <span className="hl-phase-tag">{stageTitle(chartPack.kind, stage)}</span>
        <b className="hl-phase-key">{tempo} BPM</b>
        <span className="hl-keys-note">差し替えた進行・記録しません</span>
      </> : <>
        <span className="hl-phase-tag">{stageTitle(chartPack.kind, stage)}</span>
        <b className="hl-phase-key">{seqPack && stage === 2 ? "自分のペース" : `${tempo} BPM`}</b>
        <span className="hl-keys-note">{tomorrow && stage === 5 ? "翌日に確かめる：1 周合格で確かめ終わり" : stageNote(chartPack.kind, stage, chartPack.key, shiftedKey)}</span>
        {stage > 1 && !(tomorrow && stage === 5) ? <span className="hl-miss-count">連続 <b>{streak}</b> / 2 周</span> : null}
      </>}
    </div>
  </>;

  if (resultView) {
    const lap = resultView;
    const columns = biasColumns(lap.result, lap.pack.slotsPerBeat);
    const tiles = resultTiles(lap.result, lap.pack.kind);
    const lapMarks: readonly LaneMark[] = lap.result.marks.map((mark) => ({
      bar: mark.bar, slotInBar: mark.slotInBar, kind: mark.kind, hand: mark.hand === "lh" ? "lh" : "rh",
      wrong: !mark.pitchOk && mark.kind !== "miss" && mark.kind !== "extra",
    }));
    const lapComping = lap.pack.kind === "comping" ? lap.pack : undefined;
    const pattern = lapComping
      ? {
        rh: Array.from({ length: lap.lapBars }, (_, bar) => lapComping.pattern.rh[bar % lapComping.pattern.rh.length]!),
        ...(lapComping.pattern.lh ? { lh: Array.from({ length: lap.lapBars }, (_, bar) => lapComping.pattern.lh![bar % lapComping.pattern.lh!.length]!) } : {}),
      }
      : { rh: Array.from({ length: lap.lapBars }, () => "") };
    const weakBar = lap.result.weakestBar;
    const repeatLap = () => {
      if (!connected || !timeline) return;
      void startJudged({ timeline, stage: lap.stage, free: lap.free, swapped: Boolean(lap.swappedTitle), sequence: lap.pack.kind === "sequence" });
    };
    return <section className="dojo hl cd cd-stage" data-testid="cd-stage">
      {header}
      <div className="cd-result-screen" data-testid="cd-result">
        <div className="cd-result-band" data-passed={lap.band.passed} data-testid="cd-result-band">
          <b>{lap.band.title}</b>{lap.band.detail ? <span>{lap.band.detail}</span> : null}
          <span className="cd-transport-space" />
          <Button variant="secondary" size="sm" data-testid="cd-copy-result" onClick={() => void copyResult()}>結果をコピー</Button>
          {!lap.band.passed && weakBar !== undefined
            ? <button type="button" className="cd-weak" data-testid="cd-weak" disabled={!connected} onClick={startWeak}>弱点ループ：{weakBar + 1} 小節目を {practiceTempo(pack.bpm)} BPM で</button>
            : null}
          {lap.band.nextStage ? <>
            <button type="button" className="hl-quiet" disabled={!connected} onClick={repeatLap}>もう 1 周</button>
            <button type="button" className="cd-new" onClick={() => chooseStage(lap.band.nextStage!)}>{CIRCLED[lap.band.nextStage - 1]} へ進む</button>
          </> : <button type="button" className="cd-new" data-testid="cd-again" disabled={!connected} onClick={repeatLap}>もう 1 周</button>}
        </div>
        {!connected ? <p className="hl-muted cd-retry-note" role="status">もう一度弾くには MIDI 鍵盤をつないでください。</p> : null}
        <div className="cd-stats" data-stat-count={tiles.length}>
          {tiles.map((tile) => <div key={tile.title}><small>{tile.title}</small><b data-bad={tile.bad || undefined}>{tile.value}</b><i>{tile.note}</i></div>)}
        </div>
        <div className="cd-result-detail">
          <div className="cd-bias" data-testid="cd-bias">
            <h2>マスごとの偏り<small>{lap.pack.kind === "comping" ? "型の打つ所だけ。上が遅い・下が早い" : "音を弾く所だけ。上が遅い・下が早い"}</small></h2>
            <div className="cd-bias-chart" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(28px, 1fr))` }}>
              <span className="cd-bias-zero" />
              <span className="cd-bias-band" />
              {columns.map((column) => <div key={`${column.hand}-${column.slotInBar}`} className="cd-bias-col" data-testid="cd-bias-col">
                {column.count > 0
                  ? <span className="cd-bias-bar" data-dir={column.meanMs >= 0 ? "late" : "early"} data-out={column.out || undefined}
                    style={{ height: `${Math.min(46, Math.abs(column.meanMs))}px` }}><em>{signedMs(column.meanMs)}</em></span>
                  : null}
                <span className="cd-bias-name">{column.label}</span>
                {column.misses > 0 ? <span className="cd-bias-miss">外し {column.misses}</span> : null}
              </div>)}
            </div>
            <p className="hl-muted">{resultSentence(lap.result, lap.pack.slotsPerBeat)}</p>
          </div>
          <div className="cd-bias cd-where" data-testid="cd-where">
            <h2>どこで外したか<small>最後の 1 周。印は打った所</small></h2>
            {lapComping
              ? <DrillLane pattern={pattern} slotsPerBeat={lapComping.slotsPerBeat} beatsPerBar={beatsPerBarOf(lapComping.timeSignature)} currentBar={-1}
                marks={lapMarks} barLabel={(bar) => `${bar + 1} 小節目`} />
              : <SequenceLane lines={(lap.pack as Extract<DrillPackV1, { kind: "sequence" }>).lines} slotsPerBeat={(lap.pack as Extract<DrillPackV1, { kind: "sequence" }>).slotsPerBeat}
                beatsPerBar={beatsPerBarOf(lap.pack.timeSignature)} hand={(lap.pack as Extract<DrillPackV1, { kind: "sequence" }>).hand}
                window="all" currentBar={-1} marks={lap.result.marks} showNames={lap.stage <= 4}
                {...(lap.stage === 5 && !lap.free ? { transpose: otherKeyShift(lap.pack) } : {})}
                flats={flatsFor(lap.pack.key, lap.stage === 5 && !lap.free)} />}
          </div>
        </div>
      </div>
    </section>;
  }

  return <section className="dojo hl cd cd-stage" data-testid="cd-stage" data-sequence={Boolean(seqPack) || undefined} data-comping={Boolean(lanePack) || undefined}
    style={seqPack ? { "--cd-seq-hand": GUIDE_HAND_COLORS[seqPack.hand === "lh" ? "left" : "right"] } as CSSProperties : undefined}>
    {header}
    {swapped ? <div className="cd-swapped" data-testid="cd-swapped">
      進行を「{swapped.title}」に差し替え中・記録しません
      <button type="button" className="hl-quiet cd-swap-off" data-testid="cd-swap-off" onClick={clearSwap}>元に戻す</button>
    </div> : null}
    <div className="cd-now" data-two-card-rows={activeChart.chords.length > 4 || undefined}>
      <div className="cd-now-chord" data-long={(shownChords[shownIndex]?.label ?? "").length > 6 || undefined}><small>今</small><b>{shownChords[shownIndex]?.label ?? ""}</b><i>{degreeText(shownIndex)}</i></div>
      <span className="cd-now-arrow" aria-hidden="true">→</span>
      <div className="cd-now-chord" data-next="true" data-long={(shownChords[nextShown]?.label ?? "").length > 6 || undefined}><small>次</small><b>{shownChords[nextShown]?.label ?? ""}</b><i>{degreeText(nextShown)}</i></div>
      <div className="cd-now-page">
        <span className="cd-now-bar">{Math.min(shownBars, (selfPacedBar ?? currentBar) + 1)} / {shownBars} 小節</span>
        {/* V430-FIX1d §1: 何枚目を見ているか。8 枚以下では同じ大きさの空きだけを残す。 */}
        <span className="cd-chart-pager" data-testid="cd-chart-pager" data-hidden={pagedCards ? undefined : true}>
          <button type="button" aria-label="前の 8 枚" data-testid="cd-chart-prev"
            disabled={playingNow || !pagedCards || shownPage <= 0}
            onClick={() => setCardPage(Math.max(0, stoppedPage - 1))}><ChevronLeft size={16} /></button>
          <span className="cd-chart-page-no">{pageStart + 1}–{Math.min(pageStart + 8, shownChords.length)} / {shownChords.length} 枚</span>
          <button type="button" aria-label="次の 8 枚" data-testid="cd-chart-next"
            disabled={playingNow || !pagedCards || shownPage >= cardPageCount - 1}
            onClick={() => setCardPage(Math.min(cardPageCount - 1, stoppedPage + 1))}><ChevronRight size={16} /></button>
        </span>
      </div>
      <ChartCards pack={chartPack} chords={shownChords} voicings={shownVoicings} sound={sound}
        {...(playingNow ? { current: shownIndex, done: shownIndex } : pagedCards && shownPage > 0 ? {} : { current: 0 })}
        disabled={running} showNotes={!seqPack && activeStage <= 3} page={8} start={pageStart} />
    </div>
    <p className="cd-focus"><span>意識する所</span>{chartPack.focus}</p>
    {seqPack
      ? <SequenceLane lines={seqPack.lines} slotsPerBeat={seqPack.slotsPerBeat} beatsPerBar={timeline.beatsPerBar} hand={seqPack.hand}
        window={2} currentBar={selfPacedBar ?? (running ? laneBar : -1)} playSlot={running && !selfRunning ? slotInBar : undefined}
        {...(selfRunning && activeSlot ? { activeSlot } : {})} marks={marks} showNames={activeStage <= 4}
        {...(activeStage === 5 && !activeFree ? { transpose: otherKeyShift(seqPack) } : {})} flats={flatsFor(seqPack.key, activeStage === 5 && !activeFree)} big />
      : <DrillLane pattern={lanePack!.pattern} slotsPerBeat={lanePack!.slotsPerBeat} beatsPerBar={timeline.beatsPerBar} currentBar={running ? laneBar : -1} playSlot={running ? slotInBar : undefined} marks={marks} big />}
    <div className="cd-transport" data-band={band ? "true" : undefined}>
      {(playingNow && !weak) || (!playingNow && !connected && (stage !== 1 || free)) ? <div className="cd-transport-main">
        {playingNow
          ? <Button variant="secondary" size="sm" onClick={() => { lapRef.current = undefined; setResultView(undefined); stop(); void (stage === 1 && !free ? startListening() : startCurrent()); }}>最初から</Button>
          : <span className="hl-muted">MIDI 鍵盤をつないでください</span>}
      </div> : null}
      <span className="cd-legend"><i data-kind="just" />合った<i data-kind="early" />早い<i data-kind="late" />遅い<i data-kind="miss" />外した<i data-kind="extra" />余計</span>
      {band
        ? <div className="cd-lap-band" data-passed={band.passed} data-testid="cd-lap-band">
          <b>{band.title}</b>{band.detail ? <span className="lv-tip-host cd-lap-detail"><span className="cd-lap-detail-text">{band.detail}</span><HoverTip placement="top">{band.detail}</HoverTip></span> : null}
          {band.nextStage ? <button type="button" className="cd-new" onClick={() => chooseStage(band.nextStage!)}>{CIRCLED[band.nextStage - 1]} へ進む</button> : null}
        </div>
        : <span className="cd-transport-space" />}
      {canSwap ? <span className="cd-swap-wrap">
        <button type="button" ref={swapOrigin} className="hl-quiet" data-testid="cd-swap" aria-haspopup="menu"
          aria-expanded={swapOpen} aria-controls={swapOpen ? swapMenuId : undefined} disabled={running}
          onClick={() => setSwapOpen((open) => !open)}>Deck の進行に差し替える</button>
        <VaultProgressionMenu open={swapOpen} items={swapItems} originRef={swapOrigin} menuId={swapMenuId} onPick={pickSwap} onClose={() => setSwapOpen(false)}
          emptyText={`使える進行が Deck にありません（${pack.timeSignature} で、コードの替わり目が ${SLOT_LABEL[pack.slotsPerBeat]} のマスに乗る物）`} />
      </span> : null}
      {weak ? null : stage === 1 ? null : <button type="button" className="hl-quiet" data-testid="cd-free" aria-pressed={free} onClick={toggleFree}>自由練習（記録しません）</button>}
    </div>
    <div className="hl-keyboard cd-keyboard" style={{ "--hl-key-height": "var(--cd-key-height, 132px)" } as CSSProperties}>
      <div className="hl-keyboard-head">
        <b>鍵盤</b>
        {selfRunning && sequenceGuidePitch !== undefined ? <span className="cd-seq-next" data-testid="cd-sequence-next">
          次に押す音：<strong>{noteName(sequenceGuidePitch, seqPack ? flatsFor(seqPack.key, false) : false)}</strong>
          <small>間違い {selfState.wrong} 回</small>
        </span> : null}
        <span className={seqPack ? "cd-seq-key-legend" : undefined}>
          {guideVisible ? "見本：次に弾く音" : "見本なし：押した鍵だけが光ります"}
          {seqPack && guideVisible ? <span className="cd-seq-hand-mark">{sequenceHandLabel}</span> : null}
        </span>
      </div>
      <PracticeKeyboard appearance="dojo" hideLegend compactSummary octaveConvention="scientific" range={{ minMidiNote: 36, maxMidiNote: 84 }}
        guideNotes={guideVisible ? [...shownGuide.left, ...shownGuide.right] : []}
        leftHandGuideNotes={guideVisible ? shownGuide.left : []}
        rightHandGuideNotes={guideVisible ? shownGuide.right : []}
        colorGuideHands
        nextGuideNotes={seqPack && sequenceGuidePitch !== undefined ? [sequenceGuidePitch] : []}
        allowedPitchClasses={[]} requiredPitchClasses={[]} interactionMode="neutral-monitor" level={guideVisible ? 1 : 2} matchState="empty" concealNoteNames dojoHeight={132} />
    </div>
  </section>;
}