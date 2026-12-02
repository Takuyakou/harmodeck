/**
 * P27-01/P27-02/P27-03: the Harmony Lab stage for every drill of all four tracks (19 units, 64 drills). One
 * `getDrillSpec` call gives the steps, the A/B(/C) examples, the principle, the default keys and the drill's own
 * tonality; the cards, the staff, the keyboard, the sound and the judgement all read that one source. Unit 2 adds the
 * メジャー/マイナー × 形 1〜3 tabs, the other units their small-task tabs, and every unit a 「次へ」 that opens the next
 * drill as a fresh attempt (crossing the unit and track boundary at the end).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { ChordCardMark, cardResult } from "../../../components/practice/ChordCardResult";
import { targetSnapshot, snapshotRevision } from "../../../domain/chordDojo/targetSnapshot";
import { getDrillSpec } from "../../../domain/harmonyLab/curriculum/allUnits";
import { drillRecordOf, runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { writtenPitchOf } from "../../../domain/harmonyLab/chordSpelling";
import { renderKeyText } from "../../../domain/harmonyLab/keyText";
import type {
  CompareExample, HarmonyJudgeStrictness, HarmonyKey, HarmonyLabFile, HarmonyMode, HarmonyStepSpec, HarmonyTonality,
} from "../../../domain/harmonyLab/types";
import {
  createVoiceLeadingSession, judgeVoiceLeading, noteOff, noteOn, startCard,
  SETTLE_MS, type VoiceLeadingResult, type VoiceLeadingSession,
} from "../../../domain/harmonyLab/voiceLeadingJudge";
import { heldNotes } from "../../../domain/liveMidi";
import { defaultLiveMidiStore } from "../../../liveMidi/defaultLiveMidiStore";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { openMidiPanel } from "../../../liveMidi/midiPanel";
import { answerKeyboardRange } from "../keyboardRange";
import { DojoBackButton } from "../DojoBackButton";
import { GrandStaff } from "../GrandStaff";
import { useDojoFingering } from "../useDojoFingering";
import type { FingeringChord } from "../fingering";
import { ComparePanel } from "./ComparePanel";
import { PracticeCard } from "../PracticeFrame";
import { HoverTip } from "../../../components/ui";
import { useHarmonyLabAudio } from "./harmonyLabAudio";
import { useCardStrip } from "./harmonyLabStrip";
import {
  chordSymbolOfStep, harmonyDrillTabLabel, harmonyDrillTitle, harmonyStepFunctions, harmonyTrackLabel, harmonyUnitLabel, harmonyUnitTitle,
  isCarryRelease, newHarmonyAttemptId, nextHarmonyStep, useLowWindow,
} from "./harmonyLabSession";
import { VoiceLeadingFeedback, type HarmonyFeedbackStatus } from "./VoiceLeadingFeedback";
import "./harmonyLab.css";
import { tallMarkScale, useStageFit } from "../tallKeyHeight";
import {
  FLOW_AUTO_MS, flowGoal, flowStreak, flowStreakHit, flowStreakMiss, nextFlowStep, readFlowAuto, streakMilestone, writeFlowAuto,
} from "./harmonyLabFlow";

const KEYS = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);
const TONALITY_LABEL: Record<HarmonyTonality, string> = { major: "メジャー", minor: "マイナー" };
const UNIT2_UNIT_ID = "dominant-seventh";
const UNIT4_UNIT_ID = "minor-scales-in-practice";
/** Unit 4's one A/B/C listening set is the unit's three minors, whichever of its four drills is open. */
const UNIT4_COMPARE_DRILLS = ["natural-minor", "harmonic-minor", "melodic-minor"] as const;
const NO_STEPS: readonly HarmonyStepSpec[] = [];
const NO_EXAMPLES: readonly CompareExample[] = [];
/** P27-03-fix-2 F8: the staff is drawn in this window, so the SVG scales into the panel instead of overflowing it. */
const STAFF_CROP_X = { x: 0, width: 520 } as const;

export interface HarmonyLabViewProps {
  readonly entry: {
    readonly unitId: string;
    readonly drillId: string;
    readonly key: HarmonyKey;
    readonly mode: HarmonyMode;
    readonly attemptId: string;
  };
  readonly midiView: MidiConnectionView;
  readonly connected: boolean;
  readonly onBack: () => void;
  /** A new key starts a new attempt (the same trial is never continued in another key). */
  readonly onKeyChange: (key: HarmonyKey) => void;
  readonly onModeChange: (mode: HarmonyMode) => void;
  /** Another drill of Track 1 (a form/unit tab or 「次へ」) is opened as a fresh attempt. */
  readonly onDrillChange: (unitId: string, drillId: string) => void;
  /** FLOW-01: the cleared lap goes on in another key and/or mode of the same drill (one fresh attempt). */
  readonly onContinue?: (key: HarmonyKey, mode: HarmonyMode) => void;
  readonly onRecorded?: (file: HarmonyLabFile) => void;
}

interface AttemptState {
  attemptId: string;
  stepIndex: number;
  assisted: boolean;
  revealed: boolean;
}

interface NextTarget {
  readonly unitId: string;
  readonly drillId: string;
  readonly label: string;
}

/** The examples the A/B(/C) band plays: Track 1's own pair, or Unit 4's three minors as A, B and C. */
function compareExamples(unitId: string, key: HarmonyKey, own: readonly CompareExample[]): readonly CompareExample[] {
  if (unitId !== UNIT4_UNIT_ID) return own;
  return UNIT4_COMPARE_DRILLS
    .map((drillId) => getDrillSpec(unitId, drillId, key)?.examples[0])
    .filter((example): example is CompareExample => example !== undefined);
}

export function HarmonyLabView(props: HarmonyLabViewProps) {
  const { entry, connected, midiView } = props;
  const low = useLowWindow();
  const audio = useHarmonyLabAudio();
  const spec = useMemo(() => getDrillSpec(entry.unitId, entry.drillId, entry.key), [entry.drillId, entry.key, entry.unitId]);
  const steps = spec?.steps ?? NO_STEPS;
  const examples = useMemo(() => (spec ? compareExamples(entry.unitId, entry.key, spec.examples) : NO_EXAMPLES), [entry.key, entry.unitId, spec]);
  const tonality = spec?.tonality ?? "major";
  const [attempt, setAttempt] = useState<AttemptState>({ attemptId: entry.attemptId, stepIndex: 0, assisted: false, revealed: false });
  const [strictness, setStrictness] = useState<HarmonyJudgeStrictness>(entry.mode === "recall" ? "chord-match" : "voice-leading");
  const [fingeringOn, setFingeringOn] = useState(true);
  /** Control 4-a: the grand staff is on by default; OFF gives the cards the whole stage width. */
  const [staffVisible, setStaffVisible] = useState(true);
  const [complete, setComplete] = useState(false);
  // FLOW-01: the roomy stage hands its spare height to the keyboard (150px up to 210px).
  const { roomy, extra: keyExtra } = useStageFit(`${entry.unitId}/${entry.drillId}/${entry.mode}/${entry.key}/${staffVisible ? "staff" : "no-staff"}/${complete ? "clear" : "run"}`, 60);
  /** FLOW-01: the card just passed (its burst plays once), the streak, and whether this lap had a miss. */
  const [hit, setHit] = useState<{ readonly index: number; readonly n: number }>();
  const [streak, setStreak] = useState(() => flowStreak());
  const [clean, setClean] = useState(true);
  const missedCard = useRef(-1);
  const [auto, setAuto] = useState(() => readFlowAuto());
  /** The countdown to the next key: running until it opens, or stopped by the player's hand. */
  const [countdown, setCountdown] = useState<"idle" | "running" | "stopped">("idle");
  const [result, setResult] = useState<VoiceLeadingResult>();
  const [lastHint, setLastHint] = useState<string>();
  const [recorded, setRecorded] = useState(false);
  const [file, setFile] = useState<HarmonyLabFile>();
  const [error, setError] = useState<string>();

  const concealed = entry.mode === "recall" && !attempt.revealed;
  const revealed = entry.mode === "guided" || attempt.revealed;
  const step: HarmonyStepSpec | undefined = steps[attempt.stepIndex];
  const record = file ? drillRecordOf(file, entry.unitId, entry.drillId) : undefined;
  const recommended = spec?.defaultKeys ?? [];
  const unitDrills = spec?.unit.drills ?? [];
  const isUnit2 = entry.unitId === UNIT2_UNIT_ID;

  // The judgement reads these refs, so a batch that arrives before React has drawn the new card still judges the
  // card it was judged against (and the same card is never advanced twice).
  const voice = useRef<VoiceLeadingSession>(createVoiceLeadingSession());
  const heldRef = useRef<Set<number>>(new Set());
  /** V410-01: keys still held from the card just passed; releasing them is not a wrong answer on the next card. */
  const carryNotes = useRef<Set<number>>(new Set());
  // The keyboard is a separate component: it needs the carried keys as state, not only the judge's ref.
  const [carryNoteList, setCarryNoteList] = useState<readonly number[]>([]);
  const syncCarryNotes = useCallback(() => setCarryNoteList([...carryNotes.current].sort((left, right) => left - right)), []);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const stepIndexRef = useRef(0);
  const completeRef = useRef(false);
  const assistedRef = useRef(false);
  const recordedRef = useRef(false);
  const stepRef = useRef<HarmonyStepSpec | undefined>(step);
  const stepsRef = useRef<readonly HarmonyStepSpec[]>(steps);
  const strictnessRef = useRef<HarmonyJudgeStrictness>(strictness);
  const onRecordedRef = useRef(props.onRecorded);
  stepRef.current = step;
  stepsRef.current = steps;
  strictnessRef.current = strictness;
  assistedRef.current = attempt.assisted;
  onRecordedRef.current = props.onRecorded;

  const clearSettle = useCallback(() => {
    if (settleTimer.current !== undefined) clearTimeout(settleTimer.current);
    settleTimer.current = undefined;
  }, []);

  // Opening a drill is what the home's 「続きから」 reads: the file's `lastResume` is the one source for its words.
  useEffect(() => {
    let alive = true;
    runtimeHarmonyLabRepository().saveLastResume({
      unitId: entry.unitId, drillId: entry.drillId, key: entry.key, mode: entry.mode, at: new Date().toISOString(),
    }).then((loaded) => { if (alive) { setFile(loaded); setError(undefined); } })
      .catch(() => { if (alive) setError("和声ラボの記録を読めませんでした。この記録はそのまま残しています。"); });
    return () => { alive = false; };
  }, [entry.drillId, entry.key, entry.mode, entry.unitId, syncCarryNotes]);

  useEffect(() => {
    heldRef.current = new Set(heldNotes(defaultLiveMidiStore.getState().notes));
    startCard(voice.current, [...heldRef.current]);
    return () => { clearSettle(); };
  }, [clearSettle]);

  useEffect(() => {
    if (connected) return;
    heldRef.current.clear();
    carryNotes.current.clear();
    syncCarryNotes();
    startCard(voice.current, []);
    setResult(undefined);
  }, [connected, syncCarryNotes]);

  const restart = useCallback(() => {
    audio.stop();
    clearSettle();
    voice.current = createVoiceLeadingSession();
    heldRef.current = new Set(heldNotes(defaultLiveMidiStore.getState().notes));
    carryNotes.current.clear();
    syncCarryNotes();
    startCard(voice.current, [...heldRef.current]);
    stepIndexRef.current = 0;
    completeRef.current = false;
    recordedRef.current = false;
    setAttempt({ attemptId: newHarmonyAttemptId(), stepIndex: 0, assisted: false, revealed: false });
    setResult(undefined);
    setLastHint(undefined);
    setComplete(false);
    setRecorded(false);
    setHit(undefined);
    setClean(true);
    missedCard.current = -1;
    setCountdown("idle");
    countdownStopped.current = false;
  }, [audio, clearSettle, syncCarryNotes]);

  const finish = useCallback(() => {
    if (recordedRef.current) return;
    carryNotes.current.clear();
    syncCarryNotes();
    recordedRef.current = true;
    runtimeHarmonyLabRepository().recordDrillCompletion({
      unitId: entry.unitId, drillId: entry.drillId, key: entry.key, mode: entry.mode, assisted: assistedRef.current,
    }).then((next) => {
      setFile(next);
      setRecorded(true);
      setError(undefined);
      onRecordedRef.current?.(next);
    }).catch(() => {
      recordedRef.current = false;
      setRecorded(false);
      setError("記録を保存できませんでした。もう一度お試しください。");
    });
  }, [entry.drillId, entry.key, entry.mode, entry.unitId, syncCarryNotes]);

  /** One judgement of the physically held keys; returns it (undefined when there was nothing to say). */
  const judgeNow = useCallback((nowMs: number): { readonly status: string; readonly advance: boolean } | undefined => {
    const current = stepRef.current;
    if (!current || completeRef.current) return undefined;
    const held = [...heldRef.current].sort((left, right) => left - right);
    if (!held.length) { setResult(undefined); return undefined; }
    // V410-01: while only the previous card's keys are still coming up, the next card is not judged nor shown red.
    if (isCarryRelease(held, carryNotes.current)) {
      setResult(undefined);
      return undefined;
    }
    const judgement = judgeVoiceLeading(voice.current, current, held, strictnessRef.current, nowMs, { keyPc: entry.key, tonality });
    if (judgement.advance) {
      if (judgement.hint !== undefined) setLastHint(judgement.hint);
      const next = stepIndexRef.current + 1;
      setResult(undefined);
      // FLOW-01: every passed chord is a hit of the streak; its card plays the burst once.
      const passedIndex = stepIndexRef.current;
      setStreak(flowStreakHit());
      setHit((previous) => ({ index: passedIndex, n: (previous?.n ?? 0) + 1 }));
      if (next >= stepsRef.current.length) {
        completeRef.current = true;
        setComplete(true);
        finish();
      } else {
        stepIndexRef.current = next;
        setAttempt((state) => ({ ...state, stepIndex: next }));
        // Keep the notes the player has not lifted yet: their release belongs to the card that was just passed.
        carryNotes.current = new Set(held);
        syncCarryNotes();
        startCard(voice.current, [...heldRef.current]);
      }
      return judgement;
    }
    // FLOW-01: a settled wrong chord ends the streak (once per card) and the lap is no longer ノーミス.
    if (judgement.status === "wrong" && missedCard.current !== stepIndexRef.current) {
      missedCard.current = stepIndexRef.current;
      flowStreakMiss();
      setStreak(0);
      setClean(false);
    }
    setResult(judgement);
    return judgement;
  }, [entry.key, finish, syncCarryNotes, tonality]);

  useEffect(() => {
    const unsubscribe = liveMidiService.subscribeBatches((batch) => {
      let changed = false;
      for (const event of batch.events) {
        if (event.status >= 160) continue;
        const down = event.status === 144 && event.data2 > 0;
        const up = event.status === 128 || (event.status === 144 && event.data2 === 0);
        if (down) {
          heldRef.current.add(event.data1);
          noteOn(voice.current, event.data1);
          changed = true;
        } else if (up) {
          heldRef.current.delete(event.data1);
          if (carryNotes.current.delete(event.data1)) syncCarryNotes();
          noteOff(voice.current, event.data1);
          changed = true;
        }
      }
      if (!changed) return;
      const outcome = judgeNow(performance.now());
      clearSettle();
      if (outcome?.status === "settling") {
        settleTimer.current = setTimeout(() => {
          settleTimer.current = undefined;
          judgeNow(performance.now());
        }, SETTLE_MS + 20);
      }
    });
    return () => { unsubscribe(); clearSettle(); };
  }, [clearSettle, judgeNow]);

  const cardFunctions = useMemo(() => harmonyStepFunctions(steps, entry.key, tonality), [entry.key, steps, tonality]);
  // CARD-01: one row of cards that slides to the chord to play (お手本再生 follows the chord that sounds).
  const stripLabels = useMemo(() => steps.map((item, index) => ({ degree: item.degreeLabel, ...(cardFunctions[index]?.kind ? { fn: cardFunctions[index]!.kind } : {}) })), [cardFunctions, steps]);
  const modelMatch = /^model:(\d+)$/.exec(audio.playingId ?? "");
  const stripFocus = modelMatch ? Number(modelMatch[1]) : complete ? steps.length - 1 : attempt.stepIndex;
  const strip = useCardStrip(stripLabels, stripFocus, `${entry.unitId}/${entry.drillId}/${entry.key}/${entry.mode}/${roomy ? "roomy" : low ? "low" : "base"}`);
  const fingerChords = useMemo<readonly FingeringChord[]>(() => steps.map((item) => ({
    chord: chordSymbolOfStep(item),
    notes: [...item.expectedVoicing],
    beats: 4,
    referenceHands: { lh: [...item.lhNotes], rh: [...item.rhNotes] },
  })), [steps]);
  const fingerPlans = useDojoFingering(fingerChords);
  const fingerLabels = fingeringOn && revealed ? fingerPlans[attempt.stepIndex]?.labels : undefined;

  const allMidis = useMemo(() => [...new Set([
    ...steps.flatMap((item) => [...item.lhNotes, ...item.rhNotes]),
    ...examples.flatMap((example) => example.steps.flatMap((item) => [...item.lhNotes, ...item.rhNotes])),
  ])].sort((left, right) => left - right), [examples, steps]);
  const range = useMemo(() => answerKeyboardRange(allMidis, true), [allMidis]);

  const snapshot = useMemo(() => {
    if (!step) return undefined;
    const base = targetSnapshot(
      `${attempt.attemptId}:${entry.key}:${attempt.stepIndex}`,
      chordSymbolOfStep(step),
      [...step.expectedVoicing].sort((left, right) => left - right),
      { hands: { left: [...step.lhNotes], right: [...step.rhNotes] }, ...(fingerPlans[attempt.stepIndex]?.labels ? { labels: fingerPlans[attempt.stepIndex]!.labels } : {}) },
      harmonyKeyName(entry.key, tonality),
    );
    // P27-03-fix-2 F3: the staff reads the chord's own letters, so a C♯7 shows E♯, not F.
    const notes = base.notes.map((note, index) => {
      const written = step.noteNames[index] === undefined ? undefined : writtenPitchOf(step.noteNames[index]!);
      return written === undefined ? note : { ...note, spelling: { step: written.step, alter: written.alter, octave: written.octave } };
    });
    return { ...base, notes, revision: snapshotRevision({ ...base, notes }) };
  }, [attempt.attemptId, attempt.stepIndex, entry.key, fingerPlans, step, tonality]);

  const status: HarmonyFeedbackStatus = complete ? "complete"
    : !connected || result === undefined ? "idle" : result.status;
  const drillTitle = renderKeyText(harmonyDrillTitle(entry.unitId, entry.drillId), { keyPc: entry.key, tonality });
  const instruction = entry.mode === "recall"
    ? concealed
      ? `${harmonyKeyName(entry.key, tonality)} の「${drillTitle}」を、見本なしで頭から弾いてください`
      : "答えを見ながら弾けます。この試行は記録対象外です"
    : "表示された鍵盤を順番に弾くと、次の和音へ進みます";

  // where the drill tabs / 次の形へ go
  const formOf = (drillId: string): number => Number(/form([1-3])$/.exec(drillId)?.[1] ?? 0);
  const currentForm = formOf(entry.drillId);
  const nextTarget: NextTarget | undefined = (() => {
    if (isUnit2) {
      if (!currentForm) return undefined;
      // メジャー 形 1〜3 → マイナー 形 1〜3; after マイナー 形 3 the next unit's first drill takes over.
      const nextTonality: HarmonyTonality | undefined = currentForm < 3 ? tonality : tonality === "major" ? "minor" : undefined;
      if (nextTonality) return { unitId: entry.unitId, drillId: `${nextTonality}-form${currentForm < 3 ? currentForm + 1 : 1}`, label: "次の形へ →" };
    }
    const next = nextHarmonyStep(entry.unitId, entry.drillId);
    return next ? { unitId: next.unitId, drillId: next.drillId, label: next.nextUnit ? "次のユニットへ →" : "次の小課題へ →" } : undefined;
  })();

  const openDrill = (unitId: string, drillId: string) => {
    if (unitId === entry.unitId && drillId === entry.drillId) return;
    props.onDrillChange(unitId, drillId);
  };
  const switchTonality = (next: HarmonyTonality) => {
    if (next === tonality) return;
    openDrill(entry.unitId, `${next}-form${currentForm || 1}`);
  };
  const switchForm = (form: number) => openDrill(entry.unitId, `${tonality}-form${form}`);

  // ---- FLOW-01: what the cleared lap goes on to ---------------------------------------------------------------------
  const goal = flowGoal(recommended);
  const guidedDone = record?.guidedDoneKeys ?? [];
  const recallDone = record?.recallDoneKeys ?? [];
  const assistedLap = entry.mode === "recall" && attempt.assisted;
  const guidedNow = complete && entry.mode === "guided" && !guidedDone.includes(entry.key) ? [...guidedDone, entry.key] : guidedDone;
  const recallNow = complete && entry.mode === "recall" && !assistedLap && !recallDone.includes(entry.key) ? [...recallDone, entry.key] : recallDone;
  const flowStep = complete ? nextFlowStep({
    mode: entry.mode, key: entry.key, recommended, guidedDone: guidedNow, recallDone: recallNow,
    assisted: assistedLap, hasNextDrill: nextTarget !== undefined,
  }) : undefined;
  const autoStep = flowStep?.kind === "key" || flowStep?.kind === "mode";
  const mastered = guidedNow.length >= goal && recallNow.length >= goal;
  const flowLabel = !flowStep ? "" : flowStep.kind === "key"
    ? `次は ${harmonyKeyName(flowStep.key, tonality)}${flowStep.mode === "recall" ? "（見本なし）" : ""} →`
    : flowStep.kind === "mode" ? `見本なしで ${harmonyKeyName(flowStep.key, tonality)} →`
      : flowStep.kind === "retry" ? "答えを隠してもう一度"
        : flowStep.kind === "drill" ? (nextTarget?.label ?? "") : "";
  const goNextRef = useRef<() => void>(() => undefined);
  goNextRef.current = () => {
    if (!flowStep) return;
    if (flowStep.kind === "key" || flowStep.kind === "mode") {
      if (props.onContinue) props.onContinue(flowStep.key, flowStep.mode);
      else if (flowStep.mode !== entry.mode) props.onModeChange(flowStep.mode);
      else props.onKeyChange(flowStep.key);
    } else if (flowStep.kind === "retry") restart();
    else if (flowStep.kind === "drill" && nextTarget) openDrill(nextTarget.unitId, nextTarget.drillId);
  };
  /** The player stopped this lap's countdown (any click or key that is not Enter); `もう一度` starts a new lap. */
  const countdownStopped = useRef(false);
  useEffect(() => {
    if (!(complete && recorded && autoStep && auto) || countdownStopped.current) {
      setCountdown((current) => (current === "running" ? "idle" : current));
      return undefined;
    }
    setCountdown("running");
    const timer = setTimeout(() => goNextRef.current(), FLOW_AUTO_MS);
    const stop = (event: Event) => {
      if (event instanceof KeyboardEvent && (event.key === "Enter" || event.key === "Shift" || event.key === "Control" || event.key === "Alt" || event.key === "Meta")) return;
      if (event.target instanceof Element && event.target.closest("[data-flow-continue]")) return;
      clearTimeout(timer);
      countdownStopped.current = true;
      setCountdown("stopped");
    };
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("keydown", stop, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("keydown", stop, true);
    };
  }, [auto, autoStep, complete, recorded]);
  // Enter takes the cleared lap on (the hands stay near the keys); a focused button keeps its own Enter.
  const canGoNext = complete && flowStep !== undefined && flowStep.kind !== "done";
  useEffect(() => {
    if (!canGoNext) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='dialog'], [role='menu']")) return;
      event.preventDefault();
      goNextRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canGoNext]);
  const keyHeight = low ? 132 : 150 + keyExtra;

  if (!spec) {
    return <section className="dojo hl" data-testid="harmony-lab-view" data-mode={entry.mode}>
      <header className="hl-head">
        <DojoBackButton label="和声ラボ" onBack={props.onBack} />
        <div className="hl-head-main"><h1>この小課題は開けません</h1></div>
      </header>
      <p className="hl-error" role="status">和声ラボのカリキュラムにない小課題です。一覧から選び直してください。</p>
    </section>;
  }

  return <section className="dojo hl" data-testid="harmony-lab-view" data-mode={entry.mode} data-low={low || undefined} data-roomy={roomy || undefined} data-complete={complete || undefined} data-staff={staffVisible ? "on" : "off"}>
    <header className="hl-head">
      <DojoBackButton label="和声ラボ" onBack={props.onBack} />
      <div className="hl-head-main">
        <span className="hl-kicker">{harmonyTrackLabel(spec.unit.trackId)} · {harmonyUnitLabel(entry.unitId)} · {harmonyUnitTitle(entry.unitId)}</span>
        <h1 title={drillTitle}>{drillTitle}</h1>
        <span className="hl-mastery" data-testid="harmony-lab-mastery">
          習得 ガイド {record?.guidedDoneKeys.length ?? 0}/{recommended.length || 3}・記憶 {record?.recallDoneKeys.length ?? 0}/{recommended.length || 3} キー
          <span className="hl-pips" aria-hidden="true" data-testid="harmony-lab-pips">
            {Array.from({ length: goal }, (_, index) => <i key={`g${index}`} data-kind="guided" data-on={index < guidedNow.length || undefined} />)}
            <i className="hl-pips-gap" />
            {Array.from({ length: goal }, (_, index) => <i key={`r${index}`} data-kind="recall" data-on={index < recallNow.length || undefined} />)}
          </span>
        </span>
      </div>
      <div className="hl-head-right">
        {isUnit2 ? <div className="hl-tonality" role="group" aria-label="調性">
          {(["major", "minor"] as const).map((value) => <button
            key={value}
            type="button"
            aria-pressed={tonality === value}
            data-testid={`harmony-lab-tonality-${value}`}
            onClick={() => switchTonality(value)}
          >{TONALITY_LABEL[value]}</button>)}
        </div> : null}
        <button type="button" className="hl-midi" onClick={(event) => openMidiPanel(event.currentTarget)}>MIDI 設定</button>
      </div>
    </header>

    {/* The 12 keys keep their own line: every key from C to B is visible and pressable without clipping. */}
    <div className="hl-keys-row">
      <span className="hl-keys-label">練習キー</span>
      <div className="hl-keys" role="group" aria-label="練習キー">
        {KEYS.map((key) => <button
          key={key}
          type="button"
          data-testid={`harmony-lab-key-${key}`}
          data-recommended={recommended.includes(key) ? "true" : undefined}
          data-guided={guidedNow.includes(key) || undefined}
          data-recall={recallNow.includes(key) || undefined}
          aria-pressed={entry.key === key}
          title={recommended.includes(key) ? `${harmonyKeyName(key, tonality)}（おすすめ）` : harmonyKeyName(key, tonality)}
          onClick={() => { if (entry.key !== key) props.onKeyChange(key); }}
        >{harmonyKeyTonicName(key, tonality)}</button>)}
      </div>
      <span className="hl-keys-note" data-testid="harmony-lab-key-note">
        {harmonyKeyName(entry.key, tonality)}
        {recommended.length ? ` ・ おすすめ ${recommended.map((key) => harmonyKeyName(key, tonality)).join(" / ")}` : ""}
      </span>
    </div>

    <div className="hl-controls">
      <div className="hl-modes" role="group" aria-label="練習モード">
        <button type="button" data-testid="harmony-lab-mode-guided" aria-pressed={entry.mode === "guided"} onClick={() => { if (entry.mode !== "guided") props.onModeChange("guided"); }}>ガイド</button>
        <button type="button" data-testid="harmony-lab-mode-recall" aria-pressed={entry.mode === "recall"} onClick={() => { if (entry.mode !== "recall") props.onModeChange("recall"); }}>記憶で弾く</button>
      </div>
      {isUnit2 ? <div className="hl-shapes" role="group" aria-label="押さえ方の形">
        {[1, 2, 3].map((shape) => <button
          key={shape}
          type="button"
          data-testid={`harmony-lab-form-${shape}`}
          aria-pressed={currentForm === shape}
          title={`${TONALITY_LABEL[tonality]} 形 ${shape}`}
          onClick={() => switchForm(shape)}
        >形 {shape}</button>)}
      </div> : <div className="hl-drill-tabs" role="group" aria-label="このユニットの小課題">
        {unitDrills.map((drill) => <button
          key={drill.drillId}
          type="button"
          data-testid={`harmony-lab-drill-${drill.drillId}`}
          aria-pressed={drill.drillId === entry.drillId}
          title={drill.title}
          onClick={() => openDrill(entry.unitId, drill.drillId)}
        >{renderKeyText(harmonyDrillTabLabel(drill), { keyPc: 0, tonality: drill.tonality })}</button>)}
      </div>}
      <button
        type="button"
        className="hl-toggle lv-tip-host"
        data-testid="harmony-lab-strictness-toggle"
        aria-pressed={strictness === "voice-leading"}
        onClick={() => setStrictness((current) => current === "voice-leading" ? "chord-match" : "voice-leading")}
      >{strictness === "voice-leading" ? "声部どおり" : "コード一致"}<HoverTip placement="bottom">声部どおり / コード一致 を切り替えます</HoverTip></button>
      <button
        type="button"
        className="hl-toggle"
        data-testid="harmony-lab-fingering-toggle"
        aria-pressed={fingeringOn}
        onClick={() => setFingeringOn((on) => !on)}
      >運指 {fingeringOn ? "ON" : "OFF"}</button>
      <button
        type="button"
        className="hl-toggle hl-staff-toggle lv-tip-host"
        data-testid="harmony-lab-staff-toggle"
        aria-pressed={staffVisible}
        onClick={() => setStaffVisible((visible) => !visible)}
      >大譜表 {staffVisible ? "ON" : "OFF"}<HoverTip placement="bottom">大譜表を表示 / 非表示にします</HoverTip></button>
      {entry.mode === "recall" ? <button
        type="button"
        className="hl-toggle"
        data-testid="harmony-lab-reveal-toggle"
        onClick={() => setAttempt((current) => ({ ...current, revealed: !current.revealed, assisted: current.assisted || !current.revealed }))}
      >{attempt.revealed ? "答えを隠す" : "答えを見る"}</button> : null}
      <button type="button" className="hl-quiet" data-testid="harmony-lab-restart-attempt" onClick={restart}>最初からやり直す</button>
      {entry.mode === "recall" && attempt.assisted ? <span className="hl-assisted" data-testid="harmony-lab-assisted">今回のみ練習・記録対象外</span> : null}
    </div>

    {!connected ? <MidiRequiredNotice view={midiView} compact description="実技判定と記録には MIDI 接続が必要です。試聴と構成音の確認はこのまま使えます。" /> : null}
    {error ? <p className="hl-error" role="status">{error}</p> : null}

    <ComparePanel
      examples={examples}
      keyPc={entry.key}
      tonality={tonality}
      concealed={concealed}
      isPlaying={audio.isPlaying}
      onPlayExample={(example) => { void audio.playSequence(`example:${example.id}`, example.steps.map((item) => item.expectedVoicing), { gapMs: 520 }); }}
      onPlayStep={(exampleId, _index, notes) => { void audio.play(exampleId, notes); }}
      onStop={audio.stop}
      principle={renderKeyText(spec.principle, { keyPc: entry.key, tonality })}
    />

    <div className="hl-stage">
      <div className="hl-stage-left">
        {/* CARD-01: the app's shared practice card (PracticeCard): the degree in its function's colour with the T/SD/D
            mark, the function's line on top, the chord name, the notes, the speaker. Hidden cards carry no function.
            The cards are one row that slides sideways when it does not fit (useCardStrip). */}
        <div className="hl-strip" ref={strip.frameRef} data-testid="harmony-lab-strip" style={{ "--hl-lap": complete ? 1 : attempt.stepIndex / Math.max(1, steps.length), "--hl-n": steps.length } as CSSProperties}>
        <div className="hl-strip-viewport" ref={strip.viewportRef}>
        <div className="hl-cards dojo-endless-cards" role="group" aria-label="この形の和音" data-count={steps.length}>
          {steps.map((item, index) => {
            const passed = index < attempt.stepIndex || (complete && index === steps.length - 1);
            const current = index === attempt.stepIndex && !complete;
            // FLOW-01: in 記憶 a chord the player has just recalled turns its card over (the ones ahead stay hidden).
            const hiddenCard = concealed && !passed;
            const fn = hiddenCard ? undefined : cardFunctions[index];
            return <PracticeCard
              key={`${item.degreeLabel}:${index}`}
              className="hl-card"
              testId={`harmony-lab-card-${index}`}
              degreeTestId={`harmony-lab-card-degree-${index}`}
              state={passed ? "done" : current ? "current" : "todo"}
              playing={audio.isPlaying(`step:${index}`)}
              label={hiddenCard ? `${index + 1}番目の和音を聴く` : `${item.chordSymbol}（${item.degreeLabel}）を聴く`}
              onPress={() => { void audio.play(`step:${index}`, item.expectedVoicing); }}
              degree={hiddenCard ? "\u00a0" : item.degreeLabel}
              name={hiddenCard ? "?" : item.chordSymbol}
              {...(fn?.kind ? { fn: fn.kind, fnBorrowed: fn.borrowedDominant } : {})}
              {...(hiddenCard ? {} : { notes: item.noteNames.slice(item.lhNotes.length).join(" ") })}
              {...(revealed && item.motionBadge !== undefined ? {
                status: <span className="hl-card-motion" data-testid={`harmony-lab-card-motion-${index}`} data-motion-kind={item.motionKind ?? "resolve"}>{item.motionBadge}</span>,
              } : {})}
              mark={<>
                {passed ? <ChordCardMark result={cardResult(true, false)} layer="set" corner /> : null}
                {hit?.index === index ? <span key={hit.n} className="hl-card-burst" aria-hidden="true" /> : null}
              </>}
              extra={{
                "data-current": current || undefined,
                "data-passed": passed || undefined,
                "data-hidden": hiddenCard || undefined,
                "data-turned": concealed && passed ? "true" : undefined,
                "aria-current": current ? "step" : undefined,
              }}
            />;
          })}
        </div>
        </div>
        </div>
        {complete && flowStep ? <div className="hl-clear" data-testid="harmony-lab-clear" data-clean={clean || undefined} data-mastered={mastered || undefined}>
          <span className="hl-clear-burst" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <i key={index} style={{ "--i": index } as CSSProperties} />)}</span>
          <b className="hl-clear-title">{mastered ? "習得しました" : clean ? "ノーミスでクリア" : "クリア"}</b>
          <span className="hl-clear-detail" data-testid="harmony-lab-clear-detail">
            {harmonyKeyName(entry.key, tonality)} ・ {assistedLap ? "答えを見たので記録しません" : entry.mode === "guided" ? `ガイド ${Math.min(guidedNow.length, goal)}/${goal}` : `記憶 ${Math.min(recallNow.length, goal)}/${goal}`}
          </span>
          <span className="hl-clear-space" />
          <button type="button" className="hl-quiet" data-testid="harmony-lab-again" onClick={restart}>もう一度</button>
          {autoStep ? <button
            type="button"
            className="hl-toggle lv-tip-host"
            data-testid="harmony-lab-auto"
            aria-pressed={auto}
            onClick={() => { const next = !auto; if (next) countdownStopped.current = false; setAuto(next); writeFlowAuto(next); }}
          >自動で次へ {auto ? "ON" : "OFF"}<HoverTip placement="bottom">クリアすると、少し待って次のキーへ自動で進みます</HoverTip></button> : null}
          {flowStep.kind === "done" ? <span className="hl-clear-detail">和声ラボの最後の小課題です</span> : <button
            type="button"
            className="hl-continue"
            data-flow-continue="true"
            data-testid="harmony-lab-continue"
            data-kind={flowStep.kind}
            data-countdown={countdown === "running" ? "running" : undefined}
            style={{ "--hl-auto-ms": `${FLOW_AUTO_MS}ms` } as CSSProperties}
            onClick={() => goNextRef.current()}
          ><span>{flowLabel}</span><kbd>Enter</kbd></button>}
        </div> : <div className="hl-hands" data-hidden={concealed || undefined} data-testid="harmony-lab-hands">
          {revealed && step ? <>
            <span><i data-hand="left" aria-hidden="true" />左手（最低音）<b>{step.noteNames[0]}</b></span>
            <span><i data-hand="right" aria-hidden="true" />右手（{step.rhNotes.length}音）<b>{step.noteNames.slice(step.lhNotes.length).join("・")}</b></span>
          </> : <span className="hl-muted">声部の高さは、答えを表示すると出ます</span>}
        </div>}
        <div className="hl-feedback-row">
          <VoiceLeadingFeedback
            status={status}
            {...(result?.message === undefined ? {} : { message: result.message })}
            {...(lastHint === undefined ? {} : { hint: lastHint })}
            instruction={instruction}
            recorded={recorded}
          />
          {streak >= 2 && !complete ? <span key={streak} className="hl-streak" data-testid="harmony-lab-streak" data-milestone={streakMilestone(streak) || undefined}><b>{streak}</b>連続</span> : null}
          {nextTarget ? <button
            type="button"
            className="hl-next"
            data-testid="harmony-lab-next"
            data-target={`${nextTarget.unitId}:${nextTarget.drillId}`}
            onClick={() => openDrill(nextTarget.unitId, nextTarget.drillId)}
          >{nextTarget.label}</button> : null}
        </div>
        {revealed && step && !complete ? <p className="hl-resolve" data-testid="harmony-lab-resolve-note">
          <i className="hl-resolve-swatch" aria-hidden="true" />
          <span className="hl-resolve-text">{step.voiceHintOnMismatch}</span>
          <span className="hl-resolve-marks">
            <i className="hl-common" aria-hidden="true" />共通音キープ
            <i className="hl-seventh" aria-hidden="true" />声部の解決
          </span>
        </p> : null}
      </div>
      <div className="hl-staff" data-testid="harmony-lab-staff">
        <GrandStaff
          quiet
          compact={low}
          showFingering={false}
          cropX={STAFF_CROP_X}
          {...(revealed && snapshot ? { snapshot } : {})}
          hiddenText="答えは隠しています。音だけで確かめましょう"
          captionNode={<span className="hl-staff-head">
            <span className="hl-staff-caption">{revealed && step ? `${step.chordSymbol} の構成音` : "構成音と声部の高さ"}</span>
            {revealed && step?.motionBadge !== undefined ? <span
              className="hl-resolve-pill"
              data-testid="harmony-lab-resolve-pill"
              data-motion-kind={step.motionKind ?? "resolve"}
            >{step.motionBadge}</span> : null}
            <span className="hl-staff-legend">
              <span><i data-hand="left" aria-hidden="true" />左手</span>
              <span><i data-hand="right" aria-hidden="true" />右手</span>
            </span>
          </span>}
        />
      </div>
    </div>

    <div className="hl-keyboard" data-testid="harmony-lab-keyboard" data-stage-fit-end="true" style={{ "--hl-key-height": `${keyHeight}px` } as CSSProperties}>
      {hit ? <span key={hit.n} className="hl-kb-flash" aria-hidden="true" /> : null}
      <div className="hl-keyboard-head">
        <b>鍵盤</b>
        {revealed ? <>
          <span><i data-hand="left" aria-hidden="true" />左手（最低音）</span>
          <span><i data-hand="right" aria-hidden="true" />右手（{step?.rhNotes.length ?? 3}音）</span>
        </> : <span>見本なし：答えは表示していません</span>}
        <button
          type="button"
          className="hl-quiet hl-model"
          data-testid="harmony-lab-play-model"
          onClick={() => { void audio.playSequence("model", steps.map((item) => item.expectedVoicing), { gapMs: 560 }); }}
        >この形をお手本再生</button>
      </div>
      <PracticeKeyboard
        appearance="dojo"
        hideLegend
        compactSummary
        octaveConvention="scientific"
        colorGuideHands
        range={range}
        guideNotes={revealed && step ? [...step.lhNotes, ...step.rhNotes] : []}
        leftHandGuideNotes={revealed && step ? [...step.lhNotes] : []}
        rightHandGuideNotes={revealed && step ? [...step.rhNotes] : []}
        allowedPitchClasses={revealed && step ? [...step.requiredPcs, ...step.optionalPcs] : []}
        requiredPitchClasses={revealed && step ? [...step.requiredPcs] : []}
        interactionMode={revealed ? "practice" : "neutral-monitor"}
        level={revealed ? 1 : 2}
        matchState={result?.advance ? "match" : result?.status === "wrong" ? "wrong" : "empty"}
        concealNoteNames={!revealed}
        {...(fingerLabels === undefined ? {} : { fingerLabels })}
        carryNotes={carryNoteList}
        dojoHeight={keyHeight}
        {...(keyExtra > 0 ? { markScale: tallMarkScale(keyHeight * 128 / 150) } : {})}
      />
    </div>
  </section>;
}
