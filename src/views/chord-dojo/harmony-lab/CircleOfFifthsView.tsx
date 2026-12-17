import { KeysStudioCover } from "../KeysStudioArt";
import { nextExtraRoundKey } from "./warmupExtraRound";
import { setHarmonyLabFile, useHarmonyLabFile } from "./harmonyLabFileStore";
/**
 * P27-01: the 5度圏 warm-up. One session is 19 inputs (8 scale notes, 7 diatonic chords, the I–IV–V7–I cadence); only
 * a session that began at Step 1 records its completion. The wheel, the chips and the keyboard all read the same
 * `circleOfFifths.ts` data, and the fold keeps the keyboard on screen at 1280×720.
 *
 * WARM-01: the same stage as the Harmony Lab's practice screen. The step in hand is one row of the app's shared
 * practice cards (the chords carry their function), the wheel stands where the staff stands, the keyboard runs the
 * full width and takes the spare height, every input is a hit of the streak, and a finished pass shows the clear bar
 * that goes on to the next key round the wheel. A wrong input is only 「もう一度」 while its keys are down.
 */
import { isBackgroundKeyBlocked } from "../../../components/ui/backgroundKeys";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { Modal } from "../../../components/Modal";
import { ChordCardMark, cardResult } from "../../../components/practice/ChordCardResult";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import {
  COF_FRESHNESS_MARK, COF_KEY_SIGNATURES, COF_ORDER, COF_SCALE_FINGERINGS, cofCompletion, cofKeyFreshness, cofScaleFingerLabels,
  cofStep1Guide, cofStep2BassFinger, cofStep2Chords, cofStep3BassFinger, cofStep3Cadence, judgeCofStep1, judgeCofStep2, judgeCofStep3,
  startCofPartial, startCofSession, type CofFingeringHand, type CofResult, type CofSession,
} from "../../../domain/harmonyLab/circleOfFifths";
import {
  COF_SCALE_DEGREE_LABELS, formatNoteNameWithOctave, harmonyKeyName, harmonyKeyTonicName,
} from "../../../domain/harmonyLab/spelling";
import type { HarmonyJudgeStrictness, HarmonyKey, HarmonyLabFile } from "../../../domain/harmonyLab/types";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { heldNotes } from "../../../domain/liveMidi";
import { noteOff, noteOn, SETTLE_MS } from "../../../domain/harmonyLab/voiceLeadingJudge";
import { defaultLiveMidiStore } from "../../../liveMidi/defaultLiveMidiStore";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { openMidiPanel } from "../../../liveMidi/midiPanel";
import { answerKeyboardRange } from "../keyboardRange";
import { DojoBackButton } from "../DojoBackButton";
import { useDojoFingering } from "../useDojoFingering";
import type { FingeringChord } from "../fingering";
import { PracticeCard } from "../PracticeFrame";
import { Button, HoverTip } from "../../../components/ui";
import { tallMarkScale, useStageFit } from "../tallKeyHeight";
import { cofTodayClearKeys, nextCofTodayKey } from "./cofFlow";
import { WarmupKeyStamp } from "./WarmupCompleteDialog";
import { CircleCompleteDialog } from "./CircleCompleteDialog";
import { useHarmonyLabAudio } from "./harmonyLabAudio";
import { useGlobalBpm } from "../../../components/GlobalBpmProvider";
import {
  FLOW_AUTO_MS, flowStreak, flowStreakHit, flowStreakMiss, readFlowAuto, streakMilestone, writeFlowAuto,
} from "./harmonyLabFlow";
import { chordSymbolOfStep, harmonyStepFunctions, newHarmonyAttemptId, useLowWindow } from "./harmonyLabSession";
import { useCardStrip } from "./harmonyLabStrip";
import "./harmonyLab.css";

const FRESHNESS_TEXT = { fresh: "7日以内", stale: "8日以上（復習どき）", none: "未着手" } as const;

export interface CircleOfFifthsViewProps {
  readonly initialKey: HarmonyKey;
  readonly midiView: MidiConnectionView;
  readonly connected: boolean;
  readonly onBack: () => void;
  readonly onRecorded?: (file: HarmonyLabFile) => void;
}

const inputsDone = (session: CofSession): number =>
  session.step === 1 ? session.subIndex : session.step === 2 ? 8 + session.subIndex : Math.min(19, 15 + session.subIndex);

export function CircleOfFifthsView(props: CircleOfFifthsViewProps) {
  const low = useLowWindow();
  const audio = useHarmonyLabAudio();
  // V433 U24: the 5度圏's scale and chords go at the header's common BPM — a chord holds two beats, a scale
  // note one (100 BPM: 1.2 s a chord, 0.6 s a note). How they sound (one at a time, the next stops the last) is
  // unchanged; only the room between them follows the tempo.
  const { bpm: commonBpm } = useGlobalBpm();
  const beatMs = 60_000 / commonBpm;
  const [session, setSession] = useState<CofSession>(() => startCofSession(props.initialKey, newHarmonyAttemptId()));
  const { file, error: readError } = useHarmonyLabFile();
  const [saveError, setError] = useState<string>();
  const error = saveError ?? readError;
  const [, setTick] = useState(0);
  const [result, setResult] = useState<CofResult>();
  const [hand, setHand] = useState<CofFingeringHand>("right");
  const [chordFingeringOn, setChordFingeringOn] = useState(true);
  const [strictness, setStrictness] = useState<HarmonyJudgeStrictness>("chord-match");
  const [completed, setCompleted] = useState(false);
  const [saved, setSaved] = useState(false);
  // WARM-01: the input just passed (its burst plays once), the streak, the pass's misses, the calm tip after a miss.
  const [hit, setHit] = useState<{ readonly step: number; readonly index: number; readonly n: number }>();
  const [streak, setStreak] = useState(() => flowStreak());
  const [clean, setClean] = useState(true);
  const [miss, setMiss] = useState(0);
  const [tip, setTip] = useState<string>();
  const [auto, setAuto] = useState(() => readFlowAuto());
  const extraRound = useRef<Set<HarmonyKey>>();
  const [twelveDialog, setTwelveDialog] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const wheelFocus = useRef<HTMLButtonElement>(null);
  const [todayKey, setTodayKey] = useState(() => new Date().toDateString());
  const [countdown, setCountdown] = useState<"idle" | "running" | "stopped">("idle");
  const countdownStopped = useRef(false);
  const missedInput = useRef(-1);
  const resultRef = useRef<CofResult>();

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const heldRef = useRef<Set<number>>(new Set());
  const gateRef = useRef(false);
  const recordedRef = useRef(false);
  const onRecordedRef = useRef(props.onRecorded);
  onRecordedRef.current = props.onRecorded;

  const records = file?.circleOfFifthsKeys ?? {};
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const todayKeys = useMemo(() => cofTodayClearKeys(records), [records, todayKey]);
  const key = session.key;
  const signature = COF_KEY_SIGNATURES[key];
  const step1Notes = cofStep1Guide(session);
  const step2 = useMemo(() => cofStep2Chords(key), [key]);
  const step3 = useMemo(() => cofStep3Cadence(key), [key]);
  const activeChords = session.step === 2 ? step2 : step3;
  const nowCount = records[String(key)]?.count ?? 0;
  const freshness = cofKeyFreshness(records[String(key)]);

  const chordFingerChords = useMemo<readonly FingeringChord[]>(() => activeChords.map((item) => ({
    chord: chordSymbolOfStep(item),
    notes: [...item.expectedVoicing],
    beats: 4,
    referenceHands: { lh: [...item.lhNotes], rh: [...item.rhNotes] },
  })), [activeChords]);
  const chordFingerPlans = useDojoFingering(chordFingerChords);

  const allMidis = useMemo(() => [...new Set([
    ...step1Notes,
    ...step2.flatMap((item) => [...item.lhNotes, ...item.rhNotes]),
    ...step3.flatMap((item) => [...item.lhNotes, ...item.rhNotes]),
  ])].sort((left, right) => left - right), [step1Notes, step2, step3]);
  const range = useMemo(() => answerKeyboardRange(allMidis, true), [allMidis]);

  const startSession = (nextKey: HarmonyKey) => {
    audio.stop();
    heldRef.current = new Set(heldNotes(defaultLiveMidiStore.getState().notes));
    gateRef.current = false;
    recordedRef.current = false;
    setCompleted(false);
    setSaved(false);
    setResult(undefined);
    resultRef.current = undefined;
    setTip(undefined);
    setHit(undefined);
    setClean(true);
    missedInput.current = -1;
    setCountdown("idle");
    countdownStopped.current = false;
    setSession(startCofSession(nextKey, newHarmonyAttemptId()));
    setTick((tick) => tick + 1);
  };

  const startPartial = (step: 1 | 2 | 3) => {
    audio.stop();
    startCofPartial(session, step);
    gateRef.current = false;
    setResult(undefined);
    resultRef.current = undefined;
    setTip(undefined);
    setHit(undefined);
    setClean(true);
    missedInput.current = -1;
    setCountdown("idle");
    countdownStopped.current = false;
    setCompleted(false);
    setSaved(false);
    setTick((tick) => tick + 1);
  };

  const record = (completion: { sessionId: string; key: HarmonyKey }) => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    const before = cofTodayClearKeys(recordsRef.current);
    const after = new Set(before).add(completion.key);
    const extra = extraRound.current;
    if (extra) {
      const wasIncomplete = extra.size < COF_ORDER.length;
      extra.add(completion.key);
      if (wasIncomplete && extra.size === COF_ORDER.length) setTwelveDialog(true);
    } else if (before.size === 11 && after.size === 12) setTwelveDialog(true);
    runtimeHarmonyLabRepository().recordCofCompletion({ key: completion.key, sessionId: completion.sessionId })
      .then((next) => {
        setHarmonyLabFile(next);
        setTodayKey(new Date().toDateString());
        const loaded = cofTodayClearKeys(next.circleOfFifthsKeys);
        if (!extra && !extraRound.current && before.size === 11 && loaded.size === 12) setTwelveDialog(true);
        setSaved(true);
        setError(undefined);
        onRecordedRef.current?.(next);
      })
      .catch(() => {
        recordedRef.current = false;
        setError("記録を保存できませんでした。もう一度お試しください。");
      });
  };

  /** `at` is the input that was judged (0–18), read before the judgement moved the session on. */
  const apply = (judged: CofResult, at: { readonly step: number; readonly index: number; readonly input: number }) => {
    setResult(judged);
    resultRef.current = judged;
    setTick((tick) => tick + 1);
    if (judged.advance) {
      // Every passed input is a hit of the streak; its card plays the burst once.
      setStreak(flowStreakHit());
      setHit((previous) => ({ step: at.step, index: at.index, n: (previous?.n ?? 0) + 1 }));
      setTip(undefined);
    } else if (judged.status === "wrong") {
      setMiss((count) => count + 1);
      if (missedInput.current !== at.input) {
        missedInput.current = at.input;
        flowStreakMiss();
        setStreak(0);
        setClean(false);
      }
    }
    if (judged.status === "complete") {
      setCompleted(true);
      const completion = cofCompletion(sessionRef.current);
      if (completion) record(completion);
    }
  };

  useEffect(() => {
    let judgeTimer: ReturnType<typeof setTimeout> | undefined;
    const clearJudge = () => { if (judgeTimer !== undefined) clearTimeout(judgeTimer); judgeTimer = undefined; };
    const placeOf = (current: CofSession) => ({ step: current.step, index: current.subIndex, input: inputsDone(current) });
    const judgeHeld = () => {
      const current = sessionRef.current;
      if (completed || gateRef.current) return;
      const held = [...heldRef.current].sort((left, right) => left - right);
      if (!held.length) return;
      const at = placeOf(current);
      if (current.step === 2) {
        const judged = judgeCofStep2(current, held);
        apply(judged, at);
        if (judged.advance) gateRef.current = true;
      } else if (current.step === 3) {
        // V432-R G-1: as in the Harmony Lab, only the last chord's keys still coming up are not judged; a passed chord
        // hands its held keys on as carry-over (no all-up gate), so a common tone can stay down into the next chord.
        if (held.every((note) => current.voice.carryOverNotes.has(note))) return;
        const judged = judgeCofStep3(current, held, strictness, performance.now(), { keyPc: current.key, tonality: "major" });
        apply(judged, at);
        if (!judged.advance && judged.status !== "wrong" && current.voice.extraSettlingStartMs !== undefined) {
          judgeTimer = setTimeout(() => { judgeTimer = undefined; judgeHeld(); }, SETTLE_MS + 20);
        }
      }
    };
    const unsubscribe = liveMidiService.subscribeBatches((batch) => {
      const noteOns: number[] = [];
      let changed = false;
      for (const event of batch.events) {
        if (event.status >= 160) continue;
        const down = event.status === 144 && event.data2 > 0;
        const up = event.status === 128 || (event.status === 144 && event.data2 === 0);
        if (down) {
          heldRef.current.add(event.data1);
          noteOn(sessionRef.current.voice, event.data1);
          noteOns.push(event.data1);
          changed = true;
        } else if (up) {
          heldRef.current.delete(event.data1);
          noteOff(sessionRef.current.voice, event.data1);
          changed = true;
        }
      }
      if (!changed) return;
      const current = sessionRef.current;
      if (!heldRef.current.size) {
        gateRef.current = false;
        clearJudge();
        // WARM-01: 「もう一度」 lasts only while the wrong keys are down. With the hands off, the screen waits again
        // and keeps what to play as a calm tip.
        const last = resultRef.current;
        if (last?.status === "wrong") {
          setTip(last.message ?? "音を確かめて、もう一度");
          setResult(undefined);
          resultRef.current = undefined;
        }
        return;
      }
      if (current.step === 1) {
        // WARM-01: a scale is played legato, so every key that goes down is one input: the next note is judged
        // while the last one is still held (and the right note after a wrong one counts at once).
        for (const note of noteOns) {
          const now = sessionRef.current;
          if (now.step !== 1) break;
          const at = placeOf(now);
          apply(judgeCofStep1(now, note, { keyPc: now.key, tonality: "major" }), at);
        }
        // The eighth note opens the chords: they wait until the scale's keys are up.
        if (sessionRef.current.step !== 1) gateRef.current = true;
        return;
      }
      if (gateRef.current) return;
      // A chord arrives as several note-ons; wait until the chord has settled before judging it once.
      clearJudge();
      judgeTimer = setTimeout(() => { judgeTimer = undefined; judgeHeld(); }, 70);
    });
    return () => { unsubscribe(); clearJudge(); };
  }, [completed, strictness]);

  useEffect(() => {
    if (props.connected) return;
    heldRef.current.clear();
    gateRef.current = false;
  }, [props.connected]);

  // The completed cadence advances past its last input; keep that same final chord on the display.
  const chordGuideIndex = session.step === 3 ? Math.min(session.subIndex, step3.length - 1) : session.subIndex;
  const guideChord = session.step === 1 ? undefined : activeChords[chordGuideIndex];
  const rootMidi = session.scaleRootMidi ?? step1Notes[0]!;
  const fingeringLabels = useMemo(() => {
    if (session.step === 1) return cofScaleFingerLabels(key, rootMidi, hand);
    if (!chordFingeringOn || !guideChord) return undefined;
    const plan = chordFingerPlans[chordGuideIndex];
    if (!plan) return undefined;
    // V410-01: keep the chord's right-hand labels, but give the left-hand bass the musical fingering instead of L5.
    const bass = guideChord.lhNotes[0];
    const finger = session.step === 2 ? cofStep2BassFinger(key, chordGuideIndex) : cofStep3BassFinger(key, chordGuideIndex);
    const labels = new Map(plan.labels);
    if (bass !== undefined) labels.set(bass, `L${finger}`);
    return labels;
  }, [chordFingeringOn, chordFingerPlans, chordGuideIndex, guideChord, hand, key, rootMidi, session.step]);

  const guideNotes = session.step === 1
    ? step1Notes
    : guideChord ? [...guideChord.lhNotes, ...guideChord.rhNotes] : [];
  // Keep the full scale and its finger numbers visible. Only the outline
  // follows the next note of the connected scale exercise.
  const nextScaleNote = props.connected && session.step === 1 && !completed
    ? step1Notes[session.subIndex] : undefined;

  const waitingText = session.step === 1
    ? "主音から順に、8音を1音ずつ弾きます"
    : session.step === 2
      ? "7つの和音を、最低音から揃えて順に弾きます"
      : "I – IV – V7 – I を、指定の最低音で弾きます";
  // A step's last input says what comes next, so the turn of the cards is never a surprise.
  const passText = hit && hit.step !== session.step
    ? hit.step === 1 ? "スケール完了。次はダイアトニック 7和音" : "7和音完了。次は基本進行 I – IV – V7 – I"
    : "合いました。次の入力へ";
  const feedbackStatus = completed ? "complete" : !props.connected ? "waiting" : result?.status ?? (tip ? "tip" : "waiting");
  const feedback = completed
    ? saved ? "19入力を完走し、このキーの記録に1回加えました" : "19入力を完走しました（このセッションは記録対象外です）"
    : feedbackStatus === "pass" ? passText
      : feedbackStatus === "wrong" ? result?.message ?? "音を確かめて、もう一度"
        : feedbackStatus === "tip" ? tip!
          : result?.message ?? waitingText;
  const feedbackBadge = completed ? "1周しました" : feedbackStatus === "wrong" ? "もう一度" : feedbackStatus === "pass" ? "OK" : feedbackStatus === "tip" ? "ヒント" : `ステップ ${session.step}`;

  const playScale = () => { void audio.playSequence("cof:scale", step1Notes.map((note) => [note]), { gapMs: beatMs }); };
  const playTriads = () => { void audio.playSequence("cof:triads", step2.map((item) => item.expectedVoicing), { gapMs: beatMs * 2 }); };
  const playCadence = () => { void audio.playSequence("cof:cadence", step3.map((item) => item.expectedVoicing), { gapMs: beatMs * 2 }); };

  // ---- WARM-01: the row of cards for the step in hand --------------------------------------------------------------
  const step2Functions = useMemo(() => harmonyStepFunctions(step2, key, "major"), [key, step2]);
  const step3Functions = useMemo(() => harmonyStepFunctions(step3, key, "major"), [key, step3]);
  const stepCount = session.step === 1 ? 8 : session.step === 2 ? 7 : 4;
  const stepDone = completed ? stepCount : Math.min(stepCount, session.subIndex);
  const stripLabels = useMemo(() => session.step === 1
    ? COF_SCALE_DEGREE_LABELS.map((degree) => ({ degree }))
    : (session.step === 2 ? step2 : step3).map((item, index) => {
      const fn = (session.step === 2 ? step2Functions : step3Functions)[index]?.kind;
      return { degree: item.degreeLabel, ...(fn ? { fn } : {}) };
    }), [session.step, step2, step2Functions, step3, step3Functions]);
  const modelMatch = /^cof:(?:scale|triads|cadence):(\d+)$/.exec(audio.playingId ?? "");
  const stripFocus = modelMatch ? Number(modelMatch[1]) : Math.min(stepCount - 1, stepDone);
  const { roomy, extra: keyExtra } = useStageFit(`${key}/${session.step}/${completed ? "clear" : "run"}/${session.sessionEligible ? "full" : "part"}`, 60);
  const strip = useCardStrip(stripLabels, stripFocus, `${key}/${session.step}/${roomy ? "roomy" : low ? "low" : "base"}`, session.step === 1 ? { floorPx: 72, sidePx: 14 } : { floorPx: 88 });
  const keyHeight = low ? 132 : 150 + keyExtra;

  // ---- WARM-01: what a finished pass goes on to ---------------------------------------------------------------------
  const next = extraRound.current ? nextExtraRoundKey(key, COF_ORDER, extraRound.current) : nextCofTodayKey(key, records);
  const partialPass = completed && !saved && !session.sessionEligible;
  const autoStep = completed && saved && next.due && !twelveDialog;
  const goNextRef = useRef<() => void>(() => undefined);
  goNextRef.current = () => { if (partialPass) startSession(key); else startSession(next.key); };
  useEffect(() => {
    if (!(autoStep && auto) || countdownStopped.current) {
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
  }, [auto, autoStep]);
  // Enter takes the finished pass on (the hands stay near the keys); a focused button keeps its own Enter.
  useEffect(() => {
    if (!completed) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isBackgroundKeyBlocked(event)) return;
      if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='dialog'], [role='menu']")) return;
      event.preventDefault();
      goNextRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [completed]);

  const STEP_NAMES = ["スケール", "7和音", "基本進行"] as const;
  const cardMark = (passed: boolean, index: number): ReactNode => <>
    {passed ? <ChordCardMark result={cardResult(true, false)} layer="set" corner /> : null}
    {hit && hit.step === session.step && hit.index === index ? <span key={hit.n} className="hl-card-burst" aria-hidden="true" /> : null}
  </>;
  const cardExtra = (passed: boolean, current: boolean) => ({
    "data-current": current || undefined,
    "data-passed": passed || undefined,
    "data-miss": current && feedbackStatus === "wrong" ? (miss % 2 ? "a" : "b") : undefined,
    "aria-current": current ? "step" as const : undefined,
  });
  const chordCards = (items: typeof step2, functions: typeof step2Functions, idPrefix: string, audioPrefix: string, sequence: string) => items.map((item, index) => {
    const passed = index < stepDone;
    const current = index === stepDone && !completed;
    const fn = functions[index];
    return <PracticeCard
      key={`${item.degreeLabel}:${index}`}
      className="hl-card"
      testId={`${idPrefix}-${index}`}
      state={passed ? "done" : current ? "current" : "todo"}
      playing={audio.isPlaying(`${audioPrefix}:${index}`) || audio.playingId === `${sequence}:${index}`}
      label={`${item.chordSymbol}（${item.degreeLabel}）を聴く`}
      onPress={() => { void audio.play(`${audioPrefix}:${index}`, item.expectedVoicing); }}
      degree={item.degreeLabel}
      name={item.chordSymbol}
      {...(fn?.kind ? { fn: fn.kind, fnBorrowed: fn.borrowedDominant } : {})}
      notes={item.noteNames.slice(item.lhNotes.length).join(" ")}
      mark={cardMark(passed, index)}
      extra={cardExtra(passed, current)}
    />;
  });

  const renderWheel = (dialog: boolean) => (
    <div className="hl-wheel" data-testid={dialog ? "cof-wheel-modal" : "cof-wheel"}>
      {/* Control 2-a: the dashed outer ring under the 12 keys and the central disc behind the key name. */}
      {!dialog && <svg className="hl-wheel-rings" viewBox="0 0 280 280" data-testid="cof-wheel-rings" aria-hidden="true" focusable="false">
        <circle className="hl-wheel-ring-outer" cx="140" cy="140" r="104" strokeDasharray="4 4" />
        <circle className="hl-wheel-ring-inner" cx="140" cy="140" r="54" />
      </svg>}
      {COF_ORDER.map((wheelKey) => {
        const wheelFreshness = cofKeyFreshness(records[String(wheelKey)]);
        const selected = wheelKey === key;
        return <button
          key={wheelKey}
          type="button"
          className="hl-wheel-key"
          data-testid={`cof-wheel-${dialog ? "modal-" : ""}key-${wheelKey}`}
          data-wheel-key={wheelKey}
          data-freshness={wheelFreshness}
          data-next={!dialog && completed && !partialPass && wheelKey === next.key ? "true" : undefined}
          aria-pressed={selected}
          aria-label={`${harmonyKeyName(wheelKey)} メジャー・${FRESHNESS_TEXT[wheelFreshness]}`}
          tabIndex={selected ? 0 : -1}
          ref={dialog && selected ? wheelFocus : undefined}
          onClick={() => {
            if (!selected) startSession(wheelKey);
            if (dialog) setWheelOpen(false);
          }}
          onKeyDown={(event) => {
            const index = COF_ORDER.indexOf(wheelKey);
            const move = (delta: number) => {
              event.preventDefault();
              const nextKey = COF_ORDER[(index + delta + 12) % 12]!;
              const target = event.currentTarget.closest(".hl-wheel")?.querySelector<HTMLElement>(`[data-wheel-key="${nextKey}"]`);
              target?.focus();
            };
            if (event.key === "ArrowRight" || event.key === "ArrowDown") move(1);
            else if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(-1);
            else if (event.key === "Home") { event.preventDefault(); event.currentTarget.closest(".hl-wheel")?.querySelector<HTMLElement>('[data-wheel-key="0"]')?.focus(); }
          }}
          style={dialog
            ? { left: `${50 + 42 * Math.sin(COF_ORDER.indexOf(wheelKey) * Math.PI / 6)}%`, top: `${50 - 42 * Math.cos(COF_ORDER.indexOf(wheelKey) * Math.PI / 6)}%` }
            : { "--wheel-angle": `${COF_ORDER.indexOf(wheelKey) * 30}deg` } as CSSProperties}
        >
          <span className="hl-wheel-name">{harmonyKeyTonicName(wheelKey)}</span>
          {!dialog && <span className="hl-wheel-mark" aria-hidden="true">{COF_FRESHNESS_MARK[wheelFreshness]}</span>}
        </button>;
      })}
      <div className="hl-wheel-center" aria-hidden="true">
        <b>{harmonyKeyTonicName(key)}</b>
        {!dialog && <>
          <span>メジャー</span>
          <i className="hl-wheel-progress" style={{ "--cof-done": inputsDone(session) / 19 } as CSSProperties} />
        </>}
      </div>
    </div>
  );

  if (!file) return <section className="dojo hl">
    <DojoBackButton label="和声ラボ" onBack={props.onBack} />
    {error && <p role="status" className="hl-error">{error}</p>}
  </section>;
  return <section className="dojo hl hl-cof" data-testid="harmony-lab-cof" data-low={low || undefined} data-roomy={roomy || undefined} data-step={session.step} data-complete={completed || undefined}>
    <header className="hl-cof-head">
      <DojoBackButton label="和声ラボ" onBack={props.onBack} />
      <div className="hl-head-main">
        <span className="hl-kicker">5度圏ウォームアップ · 今日の1キー</span>
        <h1><KeysStudioCover family="lab" /> {harmonyKeyName(key)} メジャー</h1>
        <span className="hl-cof-sig" data-testid="cof-sig-badge">
          {signature.sig}{signature.detail === undefined ? "" : `（${signature.detail}）`}
        </span>
        <span className="hl-mastery" data-testid="cof-total">通算 {nowCount} 回</span>
      </div>
      <div className="hl-cof-head-right">
        <span className="hl-pill" data-freshness={freshness} data-testid="harmony-lab-cof-freshness">
          {COF_FRESHNESS_MARK[freshness]} {FRESHNESS_TEXT[freshness]}
        </span>
        <span className="hl-pill" data-testid="harmony-lab-cof-inputs">入力 {inputsDone(session)} / 19</span>
        {!session.sessionEligible ? <span className="hl-assisted">今回のみ練習・記録対象外</span> : null}
        <Button variant="secondary" size="sm" onClick={(event) => openMidiPanel(event.currentTarget)}>MIDI 設定</Button>
      </div>
    </header>

    {!props.connected ? <MidiRequiredNotice view={props.midiView} settingsInHeader compact description="実技判定と記録には MIDI 接続が必要です。試聴と確認はこのまま使えます。" /> : null}
    {error ? <p className="hl-error" role="status">{error}</p> : null}

    {/* P27-03-fix-2 F10: narrow windows drop the wheel and start a key from the map's own 12-key strip. */}
    <ol className="hl-cof-strip" data-testid="cof-strip" aria-label="12キーの選択と鮮度">
      {COF_ORDER.map((stripKey) => {
        const stripFreshness = cofKeyFreshness(records[String(stripKey)]);
        return <li key={stripKey} data-freshness={stripFreshness} data-current={stripKey === key || undefined} >
          <button
            type="button"
            data-testid={`cof-strip-key-${stripKey}`}
            aria-pressed={stripKey === key}
            aria-label={`${harmonyKeyName(stripKey)} メジャー・${FRESHNESS_TEXT[stripFreshness]}${todayKeys.has(stripKey) ? "・今日クリア" : ""}`}
            onClick={() => { if (stripKey !== key) startSession(stripKey); }}
          >
            <span>{harmonyKeyTonicName(stripKey)}</span>
            <b aria-hidden="true">{COF_FRESHNESS_MARK[stripFreshness]}</b>
            {todayKeys.has(stripKey) ? <i className="hl-today-check" aria-hidden="true">✓</i> : null}
          </button>
        </li>;
      })}
    </ol>
    <p className="hl-cof-today-legend"><span aria-hidden="true">✓</span> 今日クリア</p>

    <div className="hl-stage hl-cof-stage">
      <div className="hl-stage-left">
        {/* The three steps (pressing another one starts a part practice from there) and the step's own switches. */}
        <div className="hl-cof-bar">
          <ol className="hl-cof-dots" data-testid="cof-step-dots" aria-label="3ステップの進行">
            {([1, 2, 3] as const).map((step) => {
              const done = completed || session.step > step;
              const current = !completed && session.step === step;
              const total = step === 1 ? 8 : step === 2 ? 7 : 4;
              const body = <>
                <span className="hl-cof-dot-n">{done ? <span className="hl-cof-dot-check" aria-hidden="true">✓</span> : step}</span>
                <b>{STEP_NAMES[step - 1]}</b>
                <i>{current ? `${stepDone} / ${total}` : done ? "完了" : `${total}入力`}</i>
              </>;
              return <li key={step} data-done={done || undefined} data-current={current || undefined} aria-current={current ? "step" : undefined}>
                {current ? <span className="hl-cof-dot">{body}</span> : <button
                  type="button"
                  className="hl-cof-dot lv-tip-host"
                  data-testid={`cof-partial-${step}`}
                  aria-label={`ステップ ${step} ${STEP_NAMES[step - 1]}：ここから部分練習（記録対象外）`}
                  onClick={() => startPartial(step)}
                >{body}<HoverTip placement="bottom">ここから部分練習（記録対象外）</HoverTip></button>}
              </li>;
            })}
          </ol>
          <div className="hl-step-actions">
            {session.step === 1 ? <div className="hl-hand" role="group" aria-label="メジャースケールの運指の手">
              <button type="button" data-testid="cof-fingering-hand-right" aria-pressed={hand === "right"} onClick={() => setHand("right")}>右手</button>
              <button type="button" data-testid="cof-fingering-hand-left" aria-pressed={hand === "left"} onClick={() => setHand("left")}>左手</button>
            </div> : null}
            {session.step === 3 ? <button type="button" className="hl-toggle" data-testid="cof-strictness-toggle" aria-pressed={strictness === "voice-leading"} onClick={() => setStrictness((current) => current === "voice-leading" ? "chord-match" : "voice-leading")}>{strictness === "voice-leading" ? "声部どおり" : "コード一致"}</button> : null}
            {session.step !== 1 ? <button type="button" className="hl-toggle" data-testid="cof-chord-fingering-toggle" aria-pressed={chordFingeringOn} onClick={() => setChordFingeringOn((on) => !on)}>和音運指 {chordFingeringOn ? "ON" : "OFF"}</button> : null}
            <Button variant="secondary" size="sm" data-testid="cof-step1-restart" onClick={() => startSession(key)}>最初から通し練習</Button>
          </div>
        </div>
        <div className="hl-cof-rule-row">
          <p className="hl-cof-rule" data-testid="cof-sig-rule">{signature.rule}</p>
          <button type="button" className="hl-toggle hl-cof-wheel-trigger"
            data-testid="cof-wheel-trigger" aria-haspopup="dialog" aria-expanded={wheelOpen}
            onClick={() => setWheelOpen(true)}>5度圏ホイール</button>
        </div>
        <div className="hl-strip" ref={strip.frameRef} data-testid="cof-cards" data-kind={session.step === 1 ? "scale" : "chords"} style={{ "--hl-lap": stepDone / stepCount, "--hl-n": stepCount } as CSSProperties}>
          <div className="hl-strip-viewport" ref={strip.viewportRef}>
            <div key={session.step} className="hl-cards dojo-endless-cards" role="group" aria-label={session.step === 1 ? "メジャースケールの8音" : session.step === 2 ? "ダイアトニック7和音" : "基本進行の4和音"} data-count={stepCount}>
              {session.step === 1 ? step1Notes.map((note, index) => {
                const passed = index < stepDone;
                const current = index === stepDone && !completed;
                return <PracticeCard
                  key={`${note}:${index}`}
                  className="hl-card"
                  testId={`cof-note-${index}`}
                  sound={false}
                  state={passed ? "done" : current ? "current" : "todo"}
                  playing={audio.isPlaying(`cof:note:${index}`) || audio.playingId === `cof:scale:${index}`}
                  label={`${COF_SCALE_DEGREE_LABELS[index]} ${formatNoteNameWithOctave(note, key)} を聴く`}
                  onPress={() => { void audio.play(`cof:note:${index}`, [note]); }}
                  degree={<>{COF_SCALE_DEGREE_LABELS[index]}</>}
                  name={<>{formatNoteNameWithOctave(note, key)}</>}
                  notes={<span className="hl-cof-finger" data-testid={`cof-scale-finger-${index}`}>{COF_SCALE_FINGERINGS[key][hand][index]}</span>}
                  mark={cardMark(passed, index)}
                  extra={cardExtra(passed, current)}
                />;
              }) : session.step === 2
                ? chordCards(step2, step2Functions, "cof-chord", "cof:triad", "cof:triads")
                : chordCards(step3, step3Functions, "cof-cadence", "cof:cadence", "cof:cadence")}
            </div>
          </div>
        </div>
        {completed ? <div className="hl-clear" data-testid="cof-clear" data-clean={clean || undefined}>
          <b className="hl-clear-title wu-completed-caption"><WarmupKeyStamp />{clean ? "ノーミスで完走" : "完走"}</b>
          <span className="hl-clear-detail" data-testid="cof-clear-detail">
            {harmonyKeyName(key)} メジャー ・ {saved ? `通算 ${nowCount} 回` : partialPass ? "部分練習なので記録しません" : "記録しています"}
          </span>
          <span className="hl-clear-space" />
          {partialPass ? null : <Button variant="secondary" size="sm" data-testid="cof-again" onClick={() => startSession(key)}>もう一度</Button>}
          {autoStep ? <button
            type="button"
            className="hl-toggle lv-tip-host"
            data-testid="cof-auto"
            aria-pressed={auto}
            onClick={() => { const on = !auto; if (on) countdownStopped.current = false; setAuto(on); writeFlowAuto(on); }}
          >自動で次へ {auto ? "ON" : "OFF"}<HoverTip placement="bottom">完走すると、少し待って次のキーへ自動で進みます</HoverTip></button> : null}
          {!partialPass && !next.due ? <span className="hl-clear-detail">12 キーすべて今日クリアしています</span> : null}
          <button
            type="button"
            className="hl-continue"
            data-flow-continue="true"
            data-testid="cof-continue"
            data-kind={partialPass ? "retry" : "key"}
            data-countdown={countdown === "running" ? "running" : undefined}
            style={{ "--hl-auto-ms": `${FLOW_AUTO_MS}ms` } as CSSProperties}
            onClick={() => goNextRef.current()}
          ><span>{partialPass ? "最初から通しで弾く" : `次は ${harmonyKeyName(next.key)} メジャー →`}</span><kbd>Enter</kbd></button>
        </div> : <div className="hl-hands" data-testid="cof-hands">
          {session.step === 1 ? <>
            <span><i data-hand={hand} aria-hidden="true" />次の音<b>{formatNoteNameWithOctave(step1Notes[Math.min(7, stepDone)]!, key)}</b></span>
            <span>{COF_SCALE_DEGREE_LABELS[Math.min(7, stepDone)]} ・ {hand === "right" ? "右手" : "左手"}の指<b>{COF_SCALE_FINGERINGS[key][hand][Math.min(7, stepDone)]}</b></span>
          </> : guideChord ? <>
            <span><i data-hand="left" aria-hidden="true" />左手（最低音）<b>{guideChord.noteNames[0]}</b></span>
            <span><i data-hand="right" aria-hidden="true" />右手（{guideChord.rhNotes.length}音）<b>{guideChord.noteNames.slice(guideChord.lhNotes.length).join("・")}</b></span>
          </> : null}
        </div>}
        <div className="hl-feedback-row">
          <div className="hl-feedback" data-testid="harmony-lab-cof-feedback" data-status={feedbackStatus} role="status" aria-live="polite">
            <span className="hl-feedback-badge" data-status={feedbackStatus}>{feedbackBadge}</span>
            <span className="hl-feedback-text">{feedback}</span>
          </div>
          {streak >= 2 && !completed ? <span key={streak} className="hl-streak" data-testid="cof-streak" data-milestone={streakMilestone(streak) || undefined}><b>{streak}</b>連続</span> : null}
        </div>
      </div>

      <section className="hl-cof-wheel-panel" aria-label="5度圏ホイール">
        <p className="hl-cof-axis"><span>♭系</span><span>12キー（時計回りに♯系）</span><span>♯系</span></p>
        {renderWheel(false)}
        <p className="hl-legend">
          <span data-freshness="fresh">◎ 7日以内</span>
          <span data-freshness="stale">↻ 8日以上</span>
          <span data-freshness="none">・ 未着手</span>
        </p>
      </section>
    </div>

    {wheelOpen ? <Modal ariaLabel="5度圏ホイール" initialFocusRef={wheelFocus} onClose={() => setWheelOpen(false)} panelClassName="hl-cof-wheel-dialog">
      <div className="hl-cof-wheel-dialog-head">
        <h2>5度圏ホイール</h2>
        <button type="button" className="hl-cof-wheel-dismiss" aria-label="ホイールを閉じる" onClick={() => setWheelOpen(false)}>×</button>
      </div>
      {renderWheel(true)}
      <p>{signature.rule}</p>
      <Button variant="secondary" size="sm" onClick={() => setWheelOpen(false)}>閉じる</Button>
    </Modal> : null}

    <div className="hl-keyboard" data-testid="harmony-lab-cof-keyboard" data-stage-fit-end="true" style={{ "--hl-key-height": `${keyHeight}px` } as CSSProperties}>
      {hit ? <span key={hit.n} className="hl-kb-flash" aria-hidden="true" /> : null}
      <div className="hl-keyboard-head">
        <b>鍵盤</b>
        {session.step === 1 ? null : <>
          <span><i data-hand="left" aria-hidden="true" />左手（最低音）</span>
          <span><i data-hand="right" aria-hidden="true" />右手（和音）</span>
        </>}
        <span className="hl-muted">{session.step === 1 ? `${hand === "right" ? "右手" : "左手"}の標準運指（表示のみ・判定には使いません）` : "和音運指は表示のみ・判定には使いません"}</span>
        {session.step === 1 ? <span className="hl-keyboard-fingers" data-testid="cof-finger-row">{COF_SCALE_FINGERINGS[key][hand].join(" · ")}</span> : null}
        <Button variant="secondary" size="sm" data-testid="cof-play-model" onClick={session.step === 1 ? playScale : session.step === 2 ? playTriads : playCadence}>
          お手本を聴く
        </Button>
      </div>
      <PracticeKeyboard
        appearance="dojo" studioGuideFill
        hideLegend
        compactSummary
        octaveConvention="scientific"
        colorGuideHands
        range={range}
        guideNotes={guideNotes}
        nextGuideNotes={nextScaleNote === undefined ? [] : [nextScaleNote]}
        leftHandGuideNotes={session.step === 1 && hand === "left" ? step1Notes : guideChord ? [...guideChord.lhNotes] : []}
        rightHandGuideNotes={session.step === 1 && hand === "right" ? step1Notes : guideChord ? [...guideChord.rhNotes] : []}
        allowedPitchClasses={[]}
        requiredPitchClasses={[]}
        interactionMode="neutral-monitor"
        level={1}
        matchState={result?.status === "pass" || completed ? "match" : "empty"}
        {...(fingeringLabels === undefined ? {} : { fingerLabels: fingeringLabels })}
        dojoHeight={keyHeight}
        {...(keyExtra > 0 ? { markScale: tallMarkScale(keyHeight * 128 / 150) } : {})}
      />
    </div>
    {twelveDialog ? <CircleCompleteDialog
      keys={COF_ORDER.map((item) => harmonyKeyTonicName(item))}
      stepInputCounts={[step1Notes.length, step2.length, step3.length]}
      onClose={() => setTwelveDialog(false)}
      onAgain={() => { extraRound.current = new Set(); setTwelveDialog(false); startSession(COF_ORDER[0]!); }}
      onNext={() => { setTwelveDialog(false); props.onBack(); }}
    /> : null}
  </section>;
}
