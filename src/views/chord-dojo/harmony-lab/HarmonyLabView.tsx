import { useSlidingPick } from "../../../components/motion/useSlidingPick";
import { KeysStudioCover } from "../KeysStudioArt";
import { setHarmonyLabFile } from "./harmonyLabFileStore";
/**
 * P27-01/P27-02/P27-03: the Harmony Lab stage for every drill of all four tracks (19 units, 64 drills). One
 * `getDrillSpec` call gives the steps, the A/B(/C) examples, the principle, the default keys and the drill's own
 * tonality; the cards, the staff, the keyboard, the sound and the judgement all read that one source. Unit 2 adds the
 * メジャー/マイナー × 形 1〜3 tabs, the other units their small-task tabs, and every unit a 「次へ」 that opens the next
 * drill as a fresh attempt (crossing the unit and track boundary at the end).
 */
import { isBackgroundKeyBlocked } from "../../../components/ui/backgroundKeys";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Modal } from "../../../components/Modal";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { ChordCardMark, cardResult } from "../../../components/practice/ChordCardResult";
import { targetSnapshot, snapshotRevision } from "../../../domain/chordDojo/targetSnapshot";
import { getDrillSpec } from "../../../domain/harmonyLab/curriculum/allUnits";
import { drillRecordOf, HarmonyTestSaveConflict, runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { writtenPitchOf } from "../../../domain/harmonyLab/chordSpelling";
import { renderKeyText } from "../../../domain/harmonyLab/keyText";
import type {
  CompareExample, HarmonyKey, HarmonyLabFile, HarmonyMode, HarmonyPhase, HarmonyStepSpec, HarmonyTonality,
} from "../../../domain/harmonyLab/types";
import {
  createMissTracker, drillPhase, drillState, isMissCandidate, lapPassed, sameDayKeys, trackMiss,
  MAX_MISSES, REVEAL_AFTER_MISSES, type HarmonyQueue, type MissTracker,
} from "../../../domain/harmonyLab/progress";
import { nextDelayAvailableAt } from "../../../domain/chordDojo/guidedCourse/review";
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
import { ComparePanel, compareChordPlaybackId } from "./ComparePanel";
import { StageSteps, type StageStep } from "../../../components/practice/StageSteps";
import { PracticeCard } from "../PracticeFrame";
import { Button, HoverTip, SegmentedControl } from "../../../components/ui";
import { useHarmonyLabAudio } from "./harmonyLabAudio";
import { useGlobalBpm } from "../../../components/GlobalBpmProvider";
import { useCardStrip } from "./harmonyLabStrip";
import {
  chordSymbolOfStep, harmonyConcealedFeedback, harmonyDrillTabLabel, harmonyDrillTitle, harmonyStageButtons, harmonyStepFunctions,
  harmonyTrackLabel, harmonyUnitLabel, harmonyUnitTitle, isCarryRelease, newHarmonyAttemptId, nextHarmonyStep, useLowWindow,
} from "./harmonyLabSession";
import { VoiceLeadingFeedback, type HarmonyFeedbackStatus } from "./VoiceLeadingFeedback";
import "./harmonyLab.css";
import { tallMarkScale, useStageFit } from "../tallKeyHeight";
import {
  FLOW_AUTO_MS, flowStreak, flowStreakHit, flowStreakMiss, nextFlowStep, readFlowAuto, streakMilestone, writeFlowAuto,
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
    readonly phase?: HarmonyPhase;
    readonly queue?: HarmonyQueue;
  };
  readonly midiView: MidiConnectionView;
  readonly connected: boolean;
  readonly onBack: () => void;
  /** Another drill of Track 1 (a form/unit tab or 「次へ」) is opened as a fresh attempt. */
  readonly onDrillChange: (unitId: string, drillId: string) => void;
  /** FLOW-01: the cleared lap goes on in another key and/or mode of the same drill (one fresh attempt). */
  readonly onContinue: (next: {
    readonly unitId?: string; readonly drillId?: string; readonly key: HarmonyKey; readonly mode: HarmonyMode;
    readonly phase?: HarmonyPhase; readonly queue?: HarmonyQueue;
  }) => void;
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
  const pocket = useLowWindow("(max-width: 900px) and (max-height: 690px)");
  const [compareAttempt, setCompareAttempt] = useState<string>();
  // Remember the request even while sample loading hasn't marked it as audible yet.
  const compareRequestedPlayback = useRef(false);
  const audio = useHarmonyLabAudio();
  // V433 U24: the model and the examples go at the header's common BPM, two beats a chord; only the room between
  // them changes, not how they sound (one at a time, the next stops the last).
  const { bpm: commonBpm } = useGlobalBpm();
  const chordGapMs = (60_000 / commonBpm) * 2;
  const spec = useMemo(() => getDrillSpec(entry.unitId, entry.drillId, entry.key), [entry.drillId, entry.key, entry.unitId]);
  const steps = spec?.steps ?? NO_STEPS;
  const examples = useMemo(() => (spec ? compareExamples(entry.unitId, entry.key, spec.examples) : NO_EXAMPLES), [entry.key, entry.unitId, spec]);
  const tonality = spec?.tonality ?? "major";
  const [attempt, setAttempt] = useState<AttemptState>({ attemptId: entry.attemptId, stepIndex: 0, assisted: false, revealed: false });
  const phase = entry.phase;
  const queue = entry.queue;
  const inQueue = queue !== undefined;
  const guidePhase = phase === "same-day-guide" || phase === "review-guide";
  const testPhase = phase === "delay" || phase === "check";
  const mode: HarmonyMode = phase === undefined || phase === "free" ? entry.mode : guidePhase ? "guided" : "recall";
  const fingeringOn = true;
  const [complete, setComplete] = useState(false);
  const [misses, setMisses] = useState(0);
  const [revealedCards, setRevealedCards] = useState<ReadonlySet<number>>(new Set());
  const [missShown, setMissShown] = useState<"wrong" | "voice-hint">();
  const missesRef = useRef(0);
  const missesByCard = useRef(new Map<number, number>());
  const revealedCardsRef = useRef(new Set<number>());
  const tracker = useRef<MissTracker>(createMissTracker());
  const [passedLap, setPassedLap] = useState(false);
  const [queueNow, setQueueNow] = useState<HarmonyQueue | undefined>(queue);
  // FLOW-01: the roomy stage hands its spare height to the keyboard (150px up to 210px).
  const { roomy, extra: keyExtra } = useStageFit(`${entry.unitId}/${entry.drillId}/${mode}/${entry.key}/${phase ?? "none"}/${complete ? "clear" : "run"}`, 60);
  /** FLOW-01: the card just passed (its burst plays once), the streak, and whether this lap had a miss. */
  const [hit, setHit] = useState<{ readonly index: number; readonly n: number }>();
  const [streak, setStreak] = useState(() => flowStreak());
  const clean = misses === 0;
  const [auto, setAuto] = useState(() => readFlowAuto());
  /** The countdown to the next key: running until it opens, or stopped by the player's hand. */
  const [countdown, setCountdown] = useState<"idle" | "running" | "stopped">("idle");
  const [result, setResult] = useState<VoiceLeadingResult>();
  const [lastHint, setLastHint] = useState<string>();
  const [recorded, setRecorded] = useState(false);
  const [file, setFile] = useState<HarmonyLabFile>();
  const [error, setError] = useState<string>();
  const [testRecovery, setTestRecovery] = useState<"idle" | "retry" | "retrying" | "conflict">("idle");
  const testWrite = useRef<{
    readonly save: () => Promise<HarmonyLabFile>;
    readonly nextQueue?: HarmonyQueue;
    pending: boolean;
  }>();
  const delayResultTitle = useRef<HTMLHeadingElement>(null);
  const retryToResult = useRef(false);

  const concealed = mode === "recall" && !attempt.revealed;
  const cardRevealed = revealedCards.has(attempt.stepIndex) && !complete;
  const revealed = mode === "guided" || attempt.revealed || cardRevealed;
  const staffVisible = mode === "guided" || attempt.revealed;
  const coveredCurriculumStaff = !staffVisible && (testPhase || phase === "same-day-recall");
  const soundLocked = concealed && !complete;
  const step: HarmonyStepSpec | undefined = steps[attempt.stepIndex];
  const keys = useMemo(() => sameDayKeys(entry.unitId, entry.drillId), [entry.drillId, entry.unitId]);
  const record = file ? drillRecordOf(file, entry.unitId, entry.drillId) : undefined;
  const testRow = useRef(record);
  testRow.current = record;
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
  /** V420 2-8: a 後日テスト / 腕試し lap that has begun (a card passed or one miss counted). */
  const startedRef = useRef(false);
  const stepRef = useRef<HarmonyStepSpec | undefined>(step);
  const modeRef = useRef<HarmonyMode>(mode);
  modeRef.current = mode;
  const pendingMiss = useRef(false);
  const stepsRef = useRef<readonly HarmonyStepSpec[]>(steps);
  const onRecordedRef = useRef(props.onRecorded);
  const onContinueRef = useRef(props.onContinue);
  onContinueRef.current = props.onContinue;
  stepRef.current = step;
  stepsRef.current = steps;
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
      unitId: entry.unitId, drillId: entry.drillId, key: entry.key, mode, at: new Date().toISOString(),
    }).then((loaded) => {
      setHarmonyLabFile(loaded);
      if (!alive) return;
      setFile(loaded); setError(undefined);
      if (phase === undefined) {
        const rec = drillRecordOf(loaded, entry.unitId, entry.drillId);
        const next = drillPhase(drillState(rec, Date.now(), keys), keys, rec);
        // Restore a voluntary jump to recall on the same key. Due tests and
        // previously earned progress still take precedence over a saved mode.
        if (entry.mode === "recall" && entry.key === next.key &&
            (next.phase === "same-day-guide" || next.phase === "review-guide")) {
          onContinueRef.current({ key: next.key, mode: "recall", phase: next.phase === "review-guide" ? "review-recall" : "same-day-recall" });
          return;
        }
        const nextGuide = next.phase === "same-day-guide" || next.phase === "review-guide";
        onContinueRef.current({ key: next.key, mode: next.phase === "free" ? entry.mode : nextGuide ? "guided" : "recall", phase: next.phase });
      }
    })
      .catch(() => { if (alive) setError("和声ラボの記録を読めませんでした。この記録はそのまま残しています。"); });
    return () => { alive = false; };
  }, [entry.drillId, entry.key, entry.mode, entry.unitId, keys, mode, phase, syncCarryNotes]);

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
    startedRef.current = false;
    setAttempt({ attemptId: newHarmonyAttemptId(), stepIndex: 0, assisted: false, revealed: false });
    setResult(undefined);
    setLastHint(undefined);
    setComplete(false);
    setRecorded(false);
    setHit(undefined);
    setMisses(0); missesRef.current = 0; missesByCard.current = new Map();
    setRevealedCards(new Set()); revealedCardsRef.current = new Set();
    tracker.current = createMissTracker(); setMissShown(undefined); setPassedLap(false);
    setCountdown("idle");
    countdownStopped.current = false;
  }, [audio, clearSettle, syncCarryNotes]);

  useEffect(() => () => { testWrite.current = undefined; }, []);

  const saveCompletedTest = useCallback((retry = false) => {
    const operation = testWrite.current;
    if (!operation || operation.pending) return;
    operation.pending = true;
    retryToResult.current = retry;
    setTestRecovery(retry ? "retrying" : "idle");
    setError(undefined);
    void operation.save().then((fileAfterSave) => {
      setHarmonyLabFile(fileAfterSave);
      if (testWrite.current !== operation) return;
      setFile(fileAfterSave);
      if (operation.nextQueue) setQueueNow(operation.nextQueue);
      setRecorded(true);
      setTestRecovery("idle");
      setError(undefined);
      onRecordedRef.current?.(fileAfterSave);
    }).catch((cause: unknown) => {
      if (testWrite.current !== operation) return;
      setRecorded(false);
      const conflict = cause instanceof HarmonyTestSaveConflict;
      setTestRecovery(conflict ? "conflict" : "retry");
      setError(conflict
        ? "この結果の記録を確認できません。和声ラボで現在の記録を確認してください。"
        : "記録の保存を確認できませんでした。弾き直さずに保存を再試行できます。");
    }).finally(() => { operation.pending = false; });
  }, []);

  const finish = useCallback(() => {
    if (recordedRef.current) return;
    carryNotes.current.clear();
    syncCarryNotes();
    recordedRef.current = true;
    const passed = mode === "guided" || phase === "free" ? true : lapPassed({ assisted: assistedRef.current, revealedCards: revealedCardsRef.current.size, misses: missesRef.current });
    setPassedLap(passed);
    if (phase === "delay" || phase === "check") {
      const { delayFrom, masteredAt, checkedAt } = testRow.current ?? {};
      const expectedCheckedAt = checkedAt ?? masteredAt;
      testWrite.current = {
        save: runtimeHarmonyLabRepository().prepareCompletedTestLap({
          unitId: entry.unitId, drillId: entry.drillId, key: entry.key, completedAt: new Date().toISOString(), phase, passed,
          ...(phase === "delay" && delayFrom !== undefined ? { expectedDelayFrom: delayFrom } : {}),
          ...(phase === "check" && expectedCheckedAt !== undefined ? { expectedCheckedAt } : {}),
        }),
        ...(queue ? { nextQueue: { ...queue, results: [...queue.results, { unitId: entry.unitId, drillId: entry.drillId, key: entry.key, passed }] } } : {}),
        pending: false,
      };
      saveCompletedTest();
      return;
    }
    runtimeHarmonyLabRepository().recordLap({
      unitId: entry.unitId, drillId: entry.drillId, phase: phase ?? "free", key: entry.key, mode, passed,
    }).then((next) => {
      setHarmonyLabFile(next);
      setFile(next);
      setRecorded(true);
      setError(undefined);
      onRecordedRef.current?.(next);
    }).catch(() => {
      recordedRef.current = false;
      setRecorded(false);
      setError("記録を保存できませんでした。もう一度お試しください。");
    });
  }, [entry.drillId, entry.key, entry.unitId, mode, phase, queue, saveCompletedTest, syncCarryNotes]);

  // V420 2-8: leaving a 後日テスト / 腕試し before its last card is one failed lap — but only when it had begun.
  useEffect(() => () => {
    // A completed performance remains completed even if its result could not be saved.
    if (!startedRef.current || completeRef.current || recordedRef.current) return;
    if (phase !== "delay" && phase !== "check") return;
    void runtimeHarmonyLabRepository().recordLap({
      unitId: entry.unitId, drillId: entry.drillId, phase, key: entry.key, mode, passed: false,
    }).then(setHarmonyLabFile).catch(() => undefined);
  }, [entry.drillId, entry.key, entry.unitId, mode, phase]);

  /** One judgement of the physically held keys; returns it (undefined when there was nothing to say). */
  const judgeNow = useCallback((nowMs: number): { readonly status: string; readonly advance: boolean } | undefined => {
    const current = stepRef.current;
    if (!current || completeRef.current) return undefined;
    const held = [...heldRef.current].sort((left, right) => left - right);
    if (!held.length) { trackMiss(tracker.current, false, 0, nowMs); setMissShown(undefined); setResult(undefined); return undefined; }
    // V410-01: while only the previous card's keys are still coming up, the next card is not judged nor shown red.
    if (isCarryRelease(held, carryNotes.current)) {
      setResult(undefined);
      return undefined;
    }
    const judgement = judgeVoiceLeading(voice.current, current, held, "voice-leading", nowMs, { keyPc: entry.key, tonality });
    if (judgement.advance) {
      if (judgement.hint !== undefined) setLastHint(judgement.hint);
      const next = stepIndexRef.current + 1;
      setResult(undefined);
      // FLOW-01: every passed chord is a hit of the streak; its card plays the burst once.
      const passedIndex = stepIndexRef.current;
      startedRef.current = true;
      setStreak(flowStreakHit());
      setHit((previous) => ({ index: passedIndex, n: (previous?.n ?? 0) + 1 }));
      if (next >= stepsRef.current.length) {
        completeRef.current = true;
        setComplete(true);
        finish();
      } else {
        stepIndexRef.current = next;
        tracker.current = createMissTracker(); setMissShown(undefined);
        setAttempt((state) => ({ ...state, stepIndex: next }));
        // Keep the notes the player has not lifted yet: their release belongs to the card that was just passed.
        carryNotes.current = new Set(held);
        syncCarryNotes();
        startCard(voice.current, [...heldRef.current]);
      }
      return judgement;
    }
    const candidate = isMissCandidate(current, held, carryNotes.current, judgement.status);
    if (trackMiss(tracker.current, candidate, held.length, nowMs)) {
      startedRef.current = true;
      const card = stepIndexRef.current;
      missesRef.current += 1; setMisses(missesRef.current);
      const cardMisses = (missesByCard.current.get(card) ?? 0) + 1;
      missesByCard.current.set(card, cardMisses);
      flowStreakMiss();
      setStreak(0);
      setMissShown(judgement.status === "voice-hint" ? "voice-hint" : "wrong");
      if (modeRef.current === "recall" && cardMisses >= REVEAL_AFTER_MISSES && !revealedCardsRef.current.has(card)) {
        revealedCardsRef.current = new Set([...revealedCardsRef.current, card]);
        setRevealedCards(revealedCardsRef.current);
      }
    } else if (candidate && !tracker.current.counted) {
      pendingMiss.current = true;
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
      const pending = pendingMiss.current; pendingMiss.current = false;
      if (outcome?.status === "settling" || pending) {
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
  const strip = useCardStrip(stripLabels, stripFocus, `${entry.unitId}/${entry.drillId}/${entry.key}/${mode}/${roomy ? "roomy" : low ? "low" : "base"}`);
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

  const commonNotes = useMemo(() => {
    const prev = steps[attempt.stepIndex - 1];
    if (!revealed || !step || !prev) return [];
    const before = new Set([...prev.lhNotes, ...prev.rhNotes]);
    return [...step.lhNotes, ...step.rhNotes].filter((note) => before.has(note));
  }, [attempt.stepIndex, revealed, step, steps]);
  const status: HarmonyFeedbackStatus = complete ? "complete"
    : !connected || result === undefined ? "idle" : result.status;
  const drillTitle = renderKeyText(harmonyDrillTitle(entry.unitId, entry.drillId), { keyPc: entry.key, tonality });
  const keyName = harmonyKeyName(entry.key, tonality);
  const instruction = cardRevealed && mode === "recall" && !attempt.revealed
    ? "2 回外したので、この和音だけ見本を出しています。この周は記録しません"
    : mode === "recall"
      ? concealed
        ? phase === "delay" ? `後日テスト：${keyName} で、見本なしで 1 回だけ弾きます`
          : phase === "check" ? `腕試し：${keyName} で、見本なしで 1 回だけ弾きます`
            : `${keyName} の「${drillTitle}」を、見本なしで頭から弾いてください`
        : "答えを見ながら弾けます。この試行は記録対象外です"
      // V432-1 U4 (author's decision): simpler waiting words.
      : "演奏を待っています";

  // where the drill tabs / 次の形へ go
  const formOf = (drillId: string): number => Number(/form([1-3])$/.exec(drillId)?.[1] ?? 0);
  const currentForm = formOf(entry.drillId);
  const drillPick = useSlidingPick(entry.drillId);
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

  // ---- V420: what the finished lap goes on to -----------------------------------------------------------------------
  const assistedLap = mode === "recall" && attempt.assisted;
  const state = drillState(record, Date.now(), keys);
  const testSaveBlocked = complete && testPhase && !recorded;
  const flowStep = complete && phase && !testSaveBlocked ? nextFlowStep({ phase, key: entry.key, passed: passedLap, keys, ...(queueNow ? { queue: queueNow } : {}), hasNextDrill: nextTarget !== undefined }) : undefined;
  const autoStep = flowStep?.kind === "phase" || flowStep?.kind === "queue-next";
  const mastered = complete && phase === "delay" && passedLap;
  const standaloneDelayPass = mastered && !inQueue;
  const savedDelayResult = standaloneDelayPass && recorded && record?.masteredAt !== undefined &&
    record.passes.some((pass) => pass.kind === "delay" && pass.key === entry.key);
  useEffect(() => {
    if (testPhase && recorded && retryToResult.current) {
      retryToResult.current = false;
      delayResultTitle.current?.focus({ preventScroll: true });
    }
  }, [recorded, testPhase]);
  // Use the same curriculum delta and availability policy as the live unit entry. Waiting/mastered
  // successors only open a free-practice screen, so they are not presented as the next assignment.
  const nextResultTarget = (() => {
    if (!savedDelayResult || !file || !nextTarget) return undefined;
    const nextRecord = drillRecordOf(file, nextTarget.unitId, nextTarget.drillId);
    const nextKeys = sameDayKeys(nextTarget.unitId, nextTarget.drillId);
    const next = drillPhase(drillState(nextRecord, Date.now(), nextKeys), nextKeys, nextRecord);
    return next.phase === "free" ? undefined : nextTarget;
  })();
  const recallPhase = mode === "recall" && phase !== "free";
  // ---- V420-REL 1-3d: the four steps' words ---------------------------------------------------------------
  const keyText = (key: HarmonyKey) => harmonyKeyName(key, tonality);
  const delayTimeText = (iso: string | undefined): string | undefined => {
    if (!iso) return undefined;
    const at = new Date(Date.parse(iso));
    if (Number.isNaN(at.getTime())) return undefined;
    return `${at.getMonth() + 1}月${at.getDate()}日 ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
  };
  const reviewing = phase === "review-guide" || phase === "review-recall";
  const firstKeyLap = entry.key === keys[0];
  const failLine = assistedLap ? "答えを見ました" : revealedCards.size > 0 ? "見本を出しました" : `外し ${misses} 回（2 回まで）`;
  const delayAt = record?.sameDayCompletedAt ? nextDelayAvailableAt(record.sameDayCompletedAt) : undefined;
  const reviewDelayAt = record?.delayFrom ? nextDelayAvailableAt(record.delayFrom) : undefined;
  const bandWords = ((): { readonly title: string; readonly detail?: string } | undefined => {
    if (phase === "same-day-guide") return { title: "見本で 1 周弾きました", detail: `次は ② 見本なしで弾く（${keyText(keys[0])}）` };
    if (phase === "review-guide") return { title: "見本で 1 周弾きました", detail: `次は ② 見本なしで弾く（${keyText(entry.key)}）` };
    if (phase === "same-day-recall" || phase === "review-recall") {
      if (!passedLap) return { title: "今回は記録しません", detail: failLine };
      const at = delayTimeText(phase === "review-recall" ? reviewDelayAt : delayAt);
      if (phase === "review-recall") return { title: "復習が終わりました", detail: at ? `④ 翌日のテストは ${at} から（別のキーで 1 回）` : "④ 翌日のテスト（別のキーで 1 回）" };
      if (firstKeyLap) return { title: "合格", detail: `外し ${misses} 回 ・ 次は ③ 別のキーで弾く（${keyText(keys[1])}・見本なし）` };
      return { title: "今日の分は終わりです", detail: at ? `④ 翌日のテストは ${at} から（別のキーで 1 回）` : "④ 翌日のテスト（別のキーで 1 回）" };
    }
    if (phase === "delay") {
      if (standaloneDelayPass && !savedDelayResult) {
        return { title: "記録を確認できませんでした", detail: keyText(entry.key) };
      }
      return passedLap
        ? { title: "習得しました", detail: `${keyText(entry.key)} ・ 外し ${misses} 回 ・ この${isUnit2 ? "形" : "小課題"}は「腕試し」に出るようになります` }
        : { title: "不合格 — 復習します", detail: `同じキー（${keyText(entry.key)}）を、見本で 1 周 → 見本なしで合格するまで。テストは翌日にもう一度` };
    }
    return undefined;
  })();
  const stageBand = complete ? bandWords : undefined;
  const clearTitle = !complete ? "" : stageBand ? stageBand.title
    : phase === "free" ? "1 周しました（記録しません）"
      : !passedLap ? "不合格 — 復習します" : "腕試し合格";
  const failReason = assistedLap ? " ・答えを見ました" : revealedCards.size > 0 ? " ・見本を出しました" : misses > MAX_MISSES ? "（2 回まで）" : "";
  const clearDetail = stageBand?.detail ?? `${keyName} ・ 外し ${misses} 回${recallPhase && !passedLap ? failReason : ""}`;
  const legacyFlowLabel = !flowStep ? "" : flowStep.kind === "phase"
    ? flowStep.phase === "review-guide" ? `復習：ガイドで ${keyText(flowStep.key)} →` : `見本なしで ${keyText(flowStep.key)} →`
    : flowStep.kind === "retry" ? (mode === "recall" && phase !== "free" ? "もう一度（見本なし）" : "もう一度")
      : flowStep.kind === "queue-next" ? "次の確認へ →"
        : flowStep.kind === "drill" ? (nextTarget?.label ?? "") : "";
  // 1-3d: 見本で 1 周 → ② へ進む / 1 キー目 → ③ へ進む / delay and 復習 close with 和声ラボへ戻る.
  const nextForm = isUnit2 && nextTarget ? Number(/form([1-3])$/.exec(nextTarget.drillId)?.[1] ?? 0) : 0;
  const nextFormTonality: HarmonyTonality = nextTarget?.drillId.startsWith("minor") ? "minor" : "major";
  const bandBack = !inQueue && (phase === "review-recall" || phase === "delay") && passedLap;
  const stageFlowLabel = !flowStep ? ""
    : phase === "delay" && !passedLap ? "復習を始める"
      : bandBack ? "和声ラボへ戻る"
        : flowStep.kind === "phase" ? (phase === "same-day-recall" ? "③ へ進む" : "② へ進む")
          : flowStep.kind === "retry" ? "もう一度"
            : flowStep.kind === "done" ? "和声ラボへ戻る"
              : flowStep.kind === "drill"
                ? isUnit2 && nextForm ? `次の形（${TONALITY_LABEL[nextFormTonality]} 形 ${nextForm}）へ` : (nextTarget?.label ?? "").replace(" →", "")
                : flowStep.kind === "queue-next" ? "次の確認へ" : "";
  const flowLabel = !flowStep ? ""
    : phase === "delay" && passedLap && inQueue ? "次の確認へ"
      : inQueue || phase === "free" || phase === "check" ? legacyFlowLabel : stageFlowLabel;
  const flowBack = !inQueue && !(phase === "free" || phase === "check") && (bandBack || flowStep?.kind === "done");
  const goNextRef = useRef<() => void>(() => undefined);
  goNextRef.current = () => {
    if (testSaveBlocked) return;
    if (standaloneDelayPass) {
      if (!savedDelayResult) return;
      if (nextResultTarget) openDrill(nextResultTarget.unitId, nextResultTarget.drillId);
      else props.onBack();
      return;
    }
    if (!flowStep) return;
    if (flowStep.kind === "phase") {
      const nextGuide = flowStep.phase === "review-guide" || flowStep.phase === "same-day-guide";
      props.onContinue({ key: flowStep.key, mode: nextGuide ? "guided" : "recall", phase: flowStep.phase, ...(queueNow ? { queue: queueNow } : {}) });
    } else if (flowStep.kind === "queue-next" && queueNow) {
      const item = queueNow.items[queueNow.index + 1]!;
      props.onContinue({ unitId: item.unitId, drillId: item.drillId, key: item.key, mode: "recall", phase: queueNow.kind === "today" ? "delay" : "check", queue: { ...queueNow, index: queueNow.index + 1 } });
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
  const canGoNext = standaloneDelayPass ? savedDelayResult
    : complete && flowStep !== undefined && flowStep.kind !== "done" && flowStep.kind !== "queue-end";
  useEffect(() => {
    if (!canGoNext) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isBackgroundKeyBlocked(event)) return;
      if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='dialog'], [role='menu']")) return;
      event.preventDefault();
      goNextRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canGoNext]);
  const keyHeight = low ? 132 : 150 + keyExtra;

  if (!spec) {
    return <section className="dojo hl" data-testid="harmony-lab-view" data-mode={mode}>
      <header className="hl-head">
        <DojoBackButton label="和声ラボ" onBack={props.onBack} />
        <div className="hl-head-main"><h1>この小課題は開けません</h1></div>
      </header>
      <p className="hl-error" role="status">和声ラボのカリキュラムにない小課題です。一覧から選び直してください。</p>
    </section>;
  }

  const PHASE_NAME: Record<HarmonyPhase, string> = {
    "same-day-guide": "当日 1 キー目・ガイド",
    "same-day-recall": `当日 ${entry.key === keys[1] ? 2 : 1} キー目・見本なし`,
    delay: queueNow?.kind === "today" ? `今日の確認 ${queueNow.index + 1}/${queueNow.items.length}` : "後日テスト",
    check: queueNow ? `腕試し ${queueNow.index + 1}/${queueNow.items.length}` : "腕試し",
    "review-guide": "復習・ガイド", "review-recall": "復習・見本なし", free: "自由練習",
  };
  const PHASE_NOTE: Record<HarmonyPhase, string> = {
    "same-day-guide": "見本を見ながら 1 周。合格には数えません",
    "same-day-recall": "見本なしで 1 周。外しは 2 回まで",
    delay: "見本なし・1 回勝負。外しは 2 回まで", check: "見本なし・1 回勝負。外しは 2 回まで",
    "review-guide": "外した所を、見本で確かめます", "review-recall": "見本なしで 1 周。外しは 2 回まで", free: "",
  };
  const recallFeedback = mode === "recall" && !attempt.revealed && !cardRevealed;
  const buttons = harmonyStageButtons({ phase, mode, inQueue, firstKey: entry.key === keys[0], state: state.id });

  // ---- V420-REL 1-3a: the four named steps (今日の確認・腕試し keep the phase's own tag) -----------------------
  const stageNumberOfPhase = phase === "same-day-guide" || phase === "review-guide" ? 1
    : phase === "same-day-recall" ? (firstKeyLap ? 2 : 3)
      : phase === "review-recall" ? 2
        : phase === "delay" ? 4 : 0;
  const passedSameDay = (key: HarmonyKey) => (record?.passes ?? []).some((pass) => pass.kind === "same-day" && pass.key === key);
  const firstKeyDone = !reviewing && passedSameDay(keys[0]);
  const otherKeyDone = passedSameDay(keys[1]) || record?.sameDayCompletedAt !== undefined;
  const testDone = record?.masteredAt !== undefined;
  const keyOfStep = (n: number): HarmonyKey => n === 3 ? keys[1] : reviewing ? entry.key : keys[0];
  const goToStep = (n: number) => {
    if (n === 1) props.onContinue({ key: keyOfStep(1), mode: "guided", phase: reviewing ? "review-guide" : "same-day-guide" });
    else if (n === 2) props.onContinue({ key: keyOfStep(2), mode: "recall", phase: reviewing ? "review-recall" : "same-day-recall" });
    else if (n === 3) props.onContinue({ key: keys[1], mode: "recall", phase: "same-day-recall" });
    else if (state.id === "delay-ready") props.onContinue({ key: state.key, mode: "recall", phase: "delay" });
  };
  const waitingText = state.id === "delay-waiting" ? (() => {
    const at = new Date(Date.parse(state.availableAt));
    return Number.isNaN(at.getTime()) ? undefined : `${at.getMonth() + 1}/${at.getDate()} ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")} から`;
  })() : undefined;
  const testSub = waitingText ?? (state.id === "delay-ready" ? keyText(state.key) : reviewing ? "もう一度" : undefined);
  const stepState = (n: number, done: boolean, selectable: boolean): StageStep["state"] =>
    done ? "done" : n === stageNumberOfPhase ? "current" : selectable ? "todo" : "locked";
  const stageSteps: readonly StageStep[] | undefined = !inQueue && stageNumberOfPhase > 0 ? [
    { n: 1, label: "見本で弾く", sub: keyText(reviewing ? entry.key : keys[0]), state: stepState(1, firstKeyDone || !!record?.guidedDoneKeys.includes(keys[0]), true), onSelect: () => goToStep(1) },
    { n: 2, label: "見本なしで弾く", sub: keyText(reviewing ? entry.key : keys[0]), state: stepState(2, firstKeyDone, true), onSelect: () => goToStep(2) },
    { n: 3, label: "別のキーで弾く", sub: keyText(keys[1]), state: stepState(3, otherKeyDone, firstKeyDone), ...(firstKeyDone ? { onSelect: () => goToStep(3) } : {}) },
    { n: 4, label: "翌日のテスト", ...(testSub === undefined ? {} : { sub: testSub }), state: stepState(4, testDone, state.id === "delay-ready"), ...(state.id === "delay-ready" ? { onSelect: () => goToStep(4) } : {}) },
  ] : undefined;
  // 1-3c: the ✓ of a shape/task whose day's work is done, and the unit's count for today.
  const finishedToday = (drillId: string) => (file ? drillRecordOf(file, entry.unitId, drillId)?.sameDayCompletedAt !== undefined : false);
  const unitFinished = unitDrills.filter((drill) => finishedToday(drill.drillId)).length;
  const unitCountText = unitFinished === 0 ? "まだ 1 つも終えていません" : `${unitDrills.length} つのうち ${unitFinished} つ、今日の分を終了`;
  const concealedFeedback = recallFeedback && !complete ? harmonyConcealedFeedback(missShown) : undefined;
  const head = <header className="hl-head">
    <DojoBackButton label="和声ラボ" onBack={props.onBack} />
    <KeysStudioCover family="lab" />
    <div className="hl-head-main">
      <span className="hl-kicker">{harmonyTrackLabel(spec.unit.trackId)} · {harmonyUnitLabel(entry.unitId)} · {harmonyUnitTitle(entry.unitId)}</span>
      <h1>{savedDelayResult ? "後日テスト" : drillTitle}</h1>
    </div>
    <div className="hl-head-right">
      {isUnit2 && !inQueue ? <SegmentedControl
        className="hl-tonality"
        label="調性"
        value={tonality}
        options={[
          { value: "major" as const, label: TONALITY_LABEL.major, testId: "harmony-lab-tonality-major" },
          { value: "minor" as const, label: TONALITY_LABEL.minor, testId: "harmony-lab-tonality-minor" },
        ]}
        onChange={(value) => switchTonality(value)}
      /> : null}
      {connected && <button type="button" className="hl-midi" onClick={(event) => openMidiPanel(event.currentTarget)}>MIDI 設定</button>}
    </div>
  </header>;

  // 2-1: an entry without a phase (home, map, tab, recent) reads the record first: the head and this one row only,
  // and nothing is judged until `onContinue` has handed the stage its phase.
  if (phase === undefined) {
    return <section className="dojo hl" data-testid="harmony-lab-view" data-mode={mode}>
      {head}
      {error
        ? <p className="hl-error" role="status">{error}</p>
        : <div className="hl-keys-row hl-phase-row" data-testid="harmony-lab-phase"><span className="hl-keys-note">記録を読んでいます</span></div>}
    </section>;
  }

  const compareOpen = compareAttempt === attempt.attemptId;
  const stopCompare = () => {
    if (!compareRequestedPlayback.current) return;
    compareRequestedPlayback.current = false;
    audio.stop();
  };
  const closeCompare = (practiceFocus = false) => {
    stopCompare();
    setCompareAttempt(undefined);
    if (practiceFocus) requestAnimationFrame(() => {
      strip.frameRef.current?.querySelector<HTMLButtonElement>('button[data-state="current"]')?.focus({ preventScroll: true });
    });
  };
  const compare = <ComparePanel
      examples={examples}
      keyPc={entry.key}
      tonality={tonality}
      concealed={concealed}
      isPlaying={audio.isPlaying}
      onPlayExample={(example) => {
        compareRequestedPlayback.current = true;
        void audio.playSequence(`example:${example.id}`, example.steps.map((item) => item.expectedVoicing), { gapMs: chordGapMs });
      }}
      onPlayStep={(exampleId, index, notes) => {
        compareRequestedPlayback.current = true;
        void audio.play(compareChordPlaybackId(exampleId, index), notes);
      }}
      onStop={stopCompare}
      onConfirm={() => closeCompare(true)}
      principle={renderKeyText(spec.principle, { keyPc: entry.key, tonality })}
      soundLocked={soundLocked}
    />;

  const clearPanel = complete && flowStep ? <div className={testPhase || flowStep.kind === "queue-end" ? "hl-clear hl-r6-result" : "hl-clear"} data-testid="harmony-lab-clear" data-clean={(clean && passedLap) || undefined} data-mastered={(mastered && !standaloneDelayPass) || undefined} data-phase={phase} data-passed={passedLap ? "true" : "false"} data-summary={flowStep.kind === "queue-end" || undefined}>
          {passedLap ? <span className="hl-clear-burst" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <i key={index} style={{ "--i": index } as CSSProperties} />)}</span> : null}
          <div className="hl-r6-result-reading">
          {testPhase || flowStep.kind === "queue-end" ? <h2 ref={testPhase ? delayResultTitle : undefined} tabIndex={testPhase ? -1 : undefined}>小課題の結果</h2> : null}
          {flowStep.kind === "queue-end" && queueNow ? <>
            <b className="hl-clear-title">{queueNow.kind === "today" ? "今日の確認 おわり" : "腕試し おわり"}</b>
            <span className="hl-clear-detail" data-testid="harmony-lab-clear-detail">合格 {queueNow.results.filter((item) => item.passed).length}・復習 {queueNow.results.filter((item) => !item.passed).length}</span>
            <ol className="hl-queue-summary" data-testid="harmony-lab-queue-summary">
              {queueNow.results.map((item, index) => {
                const itemTonality = getDrillSpec(item.unitId, item.drillId, item.key)?.tonality ?? "major";
                return <li key={index} data-passed={item.passed ? "true" : "false"} >
                  {harmonyUnitLabel(item.unitId)} · {harmonyKeyName(item.key, itemTonality)} <b>{item.passed ? "合格" : "復習"}</b>
                </li>;
              })}
            </ol>
          </> : <>
            <b className="hl-clear-title">{clearTitle}</b>
            <span className="hl-clear-detail" data-testid="harmony-lab-clear-detail">{clearDetail}</span>
          </>}
          </div>
          <span className="hl-clear-space" />
          <div className="hl-r6-result-actions">
          {testPhase || flowStep.kind === "queue-end" ? <h3>次はこれ</h3> : null}
          {testPhase || flowStep.kind === "retry" || flowStep.kind === "queue-end" ? null : <Button variant="secondary" size="sm" data-testid="harmony-lab-again" onClick={restart}>もう一度</Button>}
          {autoStep ? <button
            type="button"
            className="hl-toggle lv-tip-host"
            data-testid="harmony-lab-auto"
            aria-pressed={auto}
            onClick={() => { const next = !auto; if (next) countdownStopped.current = false; setAuto(next); writeFlowAuto(next); }}
          >自動で次へ {auto ? "ON" : "OFF"}<HoverTip placement="bottom">クリアすると、少し待って次のキーへ自動で進みます</HoverTip></button> : null}
          {flowStep.kind === "done" && !stageBand ? <span className="hl-clear-detail">和声ラボの最後の小課題です</span> : flowStep.kind === "queue-end" ? <button type="button" className="hl-continue" data-testid="harmony-lab-queue-back" onClick={props.onBack}><span>和声ラボへ戻る</span></button> : <button
            type="button"
            className="hl-continue"
            data-flow-continue="true"
            data-testid="harmony-lab-continue"
            data-kind={flowStep.kind}
            data-countdown={countdown === "running" ? "running" : undefined}
            style={{ "--hl-auto-ms": `${FLOW_AUTO_MS}ms` } as CSSProperties}
            onClick={() => (flowBack ? props.onBack() : goNextRef.current())}
          ><span>{flowLabel}</span><kbd>Enter</kbd></button>}
          </div>
        </div> : null;

  if (testSaveBlocked) {
    const retry = testRecovery === "retry" || testRecovery === "retrying";
    return <section className="dojo hl hl-r6-finished" data-testid="harmony-lab-view" data-mode={mode} data-phase={phase} data-complete="true" data-result-screen="true">
      {head}
      <div className="hl-clear hl-r6-result" data-testid="harmony-lab-clear">
        <div className="hl-r6-result-reading">
          <h2>小課題の記録</h2>
          <p className="hl-clear-detail" role="status">{error ?? "記録を確認しています"}</p>
        </div>
        <div className="hl-r6-result-actions">
          {retry ? <Button variant="secondary" size="sm" data-testid="harmony-lab-test-save-retry" disabled={testRecovery === "retrying"} onClick={() => saveCompletedTest(true)}>
            {testRecovery === "retrying" ? "記録を確認しています" : "保存を再試行"}
          </Button> : null}
          <Button variant="secondary" size="sm" data-testid="harmony-lab-test-save-back" onClick={props.onBack}>和声ラボへ戻る</Button>
        </div>
      </div>
    </section>;
  }

  if (savedDelayResult) {
    const modelId = "delay-result:model";
    return <section className="dojo hl hl-r6-finished hl-r6-delay-result" data-testid="harmony-lab-view" data-mode={mode} data-phase={phase} data-complete="true" data-result-screen="true">
      {head}
      <div className="hl-r6-delay-review" data-testid="harmony-lab-clear" data-passed="true" data-mastered="true" data-phase={phase}>
        <h2 ref={delayResultTitle} tabIndex={-1}>{drillTitle}</h2>
        <p data-testid="harmony-lab-clear-detail"><b className="hl-clear-title">{clearTitle}</b>。{clearDetail}</p>
        <ol data-testid="harmony-lab-result-chords" aria-label="確認した和音">
          {steps.map((item, index) => {
            const chordId = `delay-result:chord:${index}`;
            return <li key={index}><button
              type="button"
              data-testid={`harmony-lab-result-chord-${index}`}
              data-playing={audio.isPlaying(chordId) || audio.playingId === `${modelId}:${index}` || undefined}
              aria-label={`${index + 1}番目・${item.chordSymbol} を聴く`}
              onClick={() => {
                if (audio.isPlaying(chordId)) audio.stop();
                else void audio.play(chordId, item.expectedVoicing);
              }}
            >{item.chordSymbol}</button></li>;
          })}
        </ol>
        <div className="hl-r6-delay-actions">
          <Button variant="secondary" size="sm" data-testid="harmony-lab-result-model"
            aria-pressed={audio.isPlaying(modelId)}
            onClick={() => {
              if (audio.isPlaying(modelId)) audio.stop();
              else void audio.playSequence(modelId, steps.map((item) => item.expectedVoicing), { gapMs: chordGapMs });
            }}
          >{audio.isPlaying(modelId) ? "お手本を止める" : "お手本を聴く"}</Button>
          <div>
            <Button variant="secondary" size="sm" data-testid="harmony-lab-continue" onClick={props.onBack}>和声ラボへ戻る</Button>
            {nextResultTarget ? <Button size="sm" data-testid="harmony-lab-result-next" onClick={() => goNextRef.current()}>
              {nextResultTarget.label.replace(" →", "")}
            </Button> : null}
          </div>
        </div>
      </div>
    </section>;
  }

  if (complete && flowStep && (testPhase || flowStep.kind === "queue-end")) {
    // A queue, failure, or unacknowledged save retains the original focused result.
    return <section className="dojo hl hl-r6-finished" data-testid="harmony-lab-view" data-mode={mode} data-phase={phase} data-complete="true" data-result-screen="true">
      {head}
      <p className="hl-r6-finished-route">{harmonyKeyName(entry.key, tonality)} ・ {testPhase ? "見本なしで確認" : "練習する項目を確認"}</p>
      {error ? <p className="hl-error" role="status">{error}</p> : null}
      {clearPanel}
    </section>;
  }

  return <section className="dojo hl" data-testid="harmony-lab-view" data-mode={mode} data-phase={phase} data-low={low || undefined} data-pocket={pocket || undefined} data-roomy={roomy || undefined} data-complete={complete || undefined} data-staff="on">
    {head}

    {buttons.keys ? <div className="hl-keys-row">
      <span className="hl-keys-label">練習キー</span>
      <div className="hl-keys" role="group" aria-label="練習キー">
        {KEYS.map((key) => <button
          key={key}
          type="button"
          data-testid={`harmony-lab-key-${key}`}
          data-recommended={keys.includes(key) ? "true" : undefined}
          data-passed={(record?.passes ?? []).some((pass) => pass.key === key) || undefined}
          aria-pressed={entry.key === key}
          onClick={() => { if (entry.key !== key) props.onContinue({ key, mode, phase: "free" }); }}
        >{harmonyKeyTonicName(key, tonality)}</button>)}
      </div>
      <span className="hl-keys-note" data-testid="harmony-lab-key-note">
        {keyName} ・ 自由練習（記録しません）
        {state.id === "delay-waiting" ? " ・ 弾いた日は、この小課題の後日テストは出ません（翌日から受けられます）" : state.id === "mastered" ? " ・ 弾いた日は、この小課題は腕試しに出ません" : ""}
      </span>
    </div> : <div className="hl-keys-row hl-phase-row" data-testid="harmony-lab-phase" data-phase={phase}>
      {phase ? <>
        {stageSteps
          ? <StageSteps label="練習の段階" testId="harmony-lab-stage" steps={stageSteps} disabled={phase === "delay"} />
          : <span className="hl-phase-tag">{PHASE_NAME[phase]}</span>}
        <b className="hl-phase-key">{keyName}</b>
        <span className="hl-keys-note">{PHASE_NOTE[phase]}</span>
        {mode === "recall" ? <span className="hl-miss-count" data-testid="harmony-lab-miss-count" data-over={misses > MAX_MISSES || undefined}>外し <b>{misses}</b> / {MAX_MISSES}</span> : null}
      </> : <span className="hl-keys-note">記録を読んでいます</span>}
    </div>}

    <div className="hl-controls">
      {buttons.modes ? <div className="hl-modes" role="group" aria-label="練習モード">
        <button type="button" data-testid="harmony-lab-mode-guided" aria-pressed={mode === "guided"} onClick={() => { if (mode !== "guided") props.onContinue({ key: entry.key, mode: "guided", phase: "free" }); }}>ガイド</button>
        <button type="button" data-testid="harmony-lab-mode-recall" aria-pressed={mode === "recall"} onClick={() => { if (mode !== "recall") props.onContinue({ key: entry.key, mode: "recall", phase: "free" }); }}>記憶で弾く</button>
      </div> : null}
      {inQueue ? null : <>
        {/* V420-REL 1-3c: the unit's other shapes/tasks, a round mark on today's finished ones and the day's count. */}
        <span className="hl-drill-label">{isUnit2 ? "このユニットの形" : "このユニットの小課題"}</span>
        {isUnit2 ? <div ref={drillPick} className="hl-shapes lv-motion-pick hd-track" role="group" aria-label="押さえ方の形">
          {[1, 2, 3].map((shape) => {
            const done = finishedToday(`${tonality}-form${shape}`);
            return <button
              key={shape}
              type="button"
              data-testid={`harmony-lab-form-${shape}`}
              aria-pressed={currentForm === shape}
              onClick={() => switchForm(shape)}
            >{done ? <span className="lv-stage-n" aria-hidden="true">✓</span> : null}形 {shape}</button>;
          })}
        </div> : <div ref={drillPick} className="hl-drill-tabs lv-motion-pick hd-track" data-long-list={entry.unitId === "modal-triads-and-blending" || undefined} role="group" aria-label="このユニットの小課題">
          {unitDrills.map((drill) => {
            const done = finishedToday(drill.drillId);
            return <button
              key={drill.drillId}
              type="button"
              data-testid={`harmony-lab-drill-${drill.drillId}`}
              aria-pressed={drill.drillId === entry.drillId}
              onClick={() => openDrill(entry.unitId, drill.drillId)}
            >{done ? <span className="lv-stage-n" aria-hidden="true">✓</span> : null}{renderKeyText(harmonyDrillTabLabel(drill), { keyPc: 0, tonality: drill.tonality })}</button>;
          })}
        </div>}
        <span className="hl-drill-count" data-testid="harmony-lab-drill-count">{unitCountText}</span>
      </>}
      {buttons.reveal ? <button
        type="button"
        className="hl-toggle"
        data-testid="harmony-lab-reveal-toggle"
        onClick={() => setAttempt((current) => ({ ...current, revealed: !current.revealed, assisted: current.assisted || !current.revealed }))}
      >{attempt.revealed ? "答えを隠す" : "答えを見る"}</button> : null}
      {buttons.restart ? <Button variant="secondary" size="sm" data-testid="harmony-lab-restart-attempt" onClick={restart}>最初からやり直す</Button> : null}
      {buttons.free ? <Button variant="secondary" size="sm" data-testid="harmony-lab-free" onClick={() => props.onContinue({ key: entry.key, mode, phase: "free" })}>自由練習（記録しません）</Button> : null}
      {buttons.backToFlow ? <button type="button" className="hl-toggle" data-testid="harmony-lab-back-to-flow" onClick={() => props.onContinue({ key: entry.key, mode: "guided" })}>練習に戻る</button> : null}
      {mode === "recall" && attempt.assisted ? <span className="hl-assisted" data-testid="harmony-lab-assisted">{testPhase ? "答えを見たので、この確認は不合格になります" : "今回のみ練習・記録対象外"}</span> : null}
    </div>

    <div className="hl-audition">
      {!connected ? <MidiRequiredNotice view={midiView} compact description={pocket ? "接続前も試聴・構成音の確認ができます。" : "実技判定と記録には MIDI 接続が必要です。試聴と構成音の確認はこのまま使えます。"} /> : null}
      {error ? <p className="hl-error" role="status">{error}</p> : null}
      <div className="hl-compare-entry">
        <Button type="button" variant="secondary" size="sm" data-testid="harmony-lab-compare-open"
          aria-haspopup="dialog" aria-expanded={compareOpen}
          onClick={() => setCompareAttempt(attempt.attemptId)}>A/B 聴き比べ</Button>
        {soundLocked ? <span className="hl-compare-locked" data-testid="harmony-lab-compare-lock-note">弾き終わると聴けます</span> : null}
      </div>
    </div>
    {compareOpen ? <Modal ariaLabel="A/B 聴き比べ" onClose={() => closeCompare()}
      unstyled layerClassName="hl-compare-overlay" panelClassName="hl-compare-dialog">
      {compare}
    </Modal> : null}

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
            const shownCard = revealedCards.has(index);
            const hiddenCard = mode === "recall" && !attempt.revealed && !passed && !(shownCard && current);
            const fn = cardFunctions[index];
            return <PracticeCard
              key={`${item.degreeLabel}:${index}`}
              className="hl-card"
              testId={`harmony-lab-card-${index}`}
              degreeTestId={`harmony-lab-card-degree-${index}`}
              state={passed ? "done" : current ? "current" : "todo"}
              playing={audio.isPlaying(`step:${index}`)}
              label={hiddenCard ? `${index + 1}番目の和音（${item.degreeLabel}）` : `${item.chordSymbol}（${item.degreeLabel}）を聴く`}
              disabled={hiddenCard && soundLocked}
              onPress={() => { void audio.play(`step:${index}`, item.expectedVoicing); }}
              rollPitches={hiddenCard ? undefined : item.expectedVoicing}
              degree={item.degreeLabel}
              name={hiddenCard ? "?" : item.chordSymbol}
              {...(fn?.kind ? { fn: fn.kind, fnBorrowed: fn.borrowedDominant } : {})}
              {...(hiddenCard ? {} : { notes: item.noteNames.slice(item.lhNotes.length).join(" ") })}
              {...((mode === "guided" || attempt.revealed || (shownCard && current)) && item.motionBadge !== undefined ? {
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
                "data-turned": mode === "recall" && !attempt.revealed && passed ? "true" : undefined,
                "data-revealed": shownCard ? "true" : undefined,
                "aria-current": current ? "step" : undefined,
              }}
            />;
          })}
        </div>
        </div>
        </div>
        {complete && flowStep ? (testPhase || flowStep.kind === "queue-end" ? null : clearPanel) : <div className="hl-hands" data-hidden={!revealed || undefined} data-testid="harmony-lab-hands">
          {revealed && step ? <>
            <span><i data-hand="left" aria-hidden="true" />左手（最低音）<b>{step.noteNames[0]}</b></span>
            <span><i data-hand="right" aria-hidden="true" />右手（{step.rhNotes.length}音）<b>{step.noteNames.slice(step.lhNotes.length).join("・")}</b></span>
          </> : <span className="hl-muted">見本なし：度数から、自分で組み立てます</span>}
        </div>}
        <div className="hl-feedback-row">
          <VoiceLeadingFeedback
            status={concealedFeedback ? concealedFeedback.status : status}
            {...(concealedFeedback
              ? (concealedFeedback.message === undefined ? {} : { message: concealedFeedback.message })
              : result?.message === undefined ? {} : { message: result.message })}
            {...(lastHint === undefined || recallFeedback ? {} : { hint: lastHint })}
            instruction={instruction}
            recorded={recorded}
          />
          {streak >= 2 && !complete ? <span key={streak} className="hl-streak" data-testid="harmony-lab-streak" data-milestone={streakMilestone(streak) || undefined}><b>{streak}</b>連続</span> : null}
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
          {...(staffVisible && snapshot ? { snapshot } : {})}
          hiddenText={coveredCurriculumStaff ? "度数から組み立てます。" : "見本なしの間は、譜面も隠しています"}
          captionNode={<span className="hl-staff-head">
            <span className="hl-staff-caption">{coveredCurriculumStaff ? "見本なし" : staffVisible && step ? `${step.chordSymbol} の構成音` : "構成音と声部の高さ"}</span>
            {staffVisible && step?.motionBadge !== undefined ? <span
              className="hl-resolve-pill"
              data-testid="harmony-lab-resolve-pill"
              data-motion-kind={step.motionKind ?? "resolve"}
            >{step.motionBadge}</span> : null}
            {!coveredCurriculumStaff ? <span className="hl-staff-legend">
              <span><i data-hand="left" aria-hidden="true" />左手</span>
              <span><i data-hand="right" aria-hidden="true" />右手</span>
            </span> : null}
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
        <Button
          variant="secondary"
          size="sm"
          data-testid="harmony-lab-play-model"
          disabled={soundLocked}
          onClick={() => { void audio.playSequence("model", steps.map((item) => item.expectedVoicing), { gapMs: chordGapMs }); }}
        >この形をお手本再生</Button>
      </div>
      <PracticeKeyboard
        appearance="dojo" studioGuideFill
        hideLegend
        compactSummary
        octaveConvention="scientific"
        colorGuideHands
        range={range}
        guideNotes={revealed && step ? [...step.lhNotes, ...step.rhNotes] : []}
        commonGuideNotes={commonNotes}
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
