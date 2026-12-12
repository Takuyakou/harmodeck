import { Check } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SegmentedControl } from "../../../components/ui";
import { Button } from "../../../components/ui";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { useGlobalBpm } from "../../../components/GlobalBpmProvider";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { defaultLiveMidiStore } from "../../../liveMidi/defaultLiveMidiStore";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import { heldNotes } from "../../../domain/liveMidi";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import type { HarmonyKey, HarmonyLabFile } from "../../../domain/harmonyLab/types";
import {
  TEN_TRIAD_KEYS, TEN_TRIADS, type TenTriadMode, type TenTriadHand, type TenTriadRepeats,
  type TenTriadSession, createTenTriadSession, judgeTenTriadChord, judgeTenTriadNoteOn,
  nextTenTriadKey, tenTriadArpeggioIndices, tenTriadCurrentNotes,
  tenTriadExpected, tenTriadInputCount, tenTriadReachedTwelve, tenTriadTodayClearKeys, tenTriadsForKey,
  displayTenTriadDegree,
} from "../../../domain/harmonyLab/tenTriads";
import { harmonyKeyName, formatNoteNameWithOctave } from "../../../domain/harmonyLab/spelling";
import { flowStreak, flowStreakHit, flowStreakMiss, readFlowAuto, writeFlowAuto, FLOW_AUTO_MS } from "./harmonyLabFlow";
import { useHarmonyLabAudio } from "./harmonyLabAudio";
import { WarmupCompleteDialog } from "./WarmupCompleteDialog";
import { DojoBackButton } from "../DojoBackButton";
import "./harmonyLab.css";

export interface TenTriadWarmupViewProps {
  readonly initialKey: HarmonyKey;
  readonly midiView: MidiConnectionView;
  readonly connected: boolean;
  readonly onBack: () => void;
  readonly onRecorded?: (file: HarmonyLabFile) => void;
}

type ViewMode = TenTriadMode;
type ViewHand = TenTriadHand;

const SETTLE_MS = 70;

const modeOptions: { value: ViewMode; label: string }[] = [
  { value: "arpeggio", label: "アルペジオ" }, { value: "chord", label: "和音押し" },
];
const handOptions: { value: ViewHand; label: string }[] = [
  { value: "right", label: "右手" }, { value: "left", label: "左手" }, { value: "both", label: "両手" },
];
const repeatOptions: { value: `${TenTriadRepeats}`; label: string }[] = [
  { value: "1", label: "1往復" }, { value: "2", label: "2往復" },
];
const orderOptions = [
  { value: "chromatic", label: "半音順" }, { value: "cof", label: "5度圏" },
] as const;

function keyboardRange(notes: readonly number[]) {
  let min = Math.min(48, ...notes);
  let max = Math.max(84, ...notes);
  while (min < 48) { min += 12; max += 12; }
  while (max > 96) { min -= 12; max -= 12; }
  return { minMidiNote: Math.max(0, min), maxMidiNote: Math.min(127, max) };
}

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
function bracketSpan(notes: readonly number[], range: { readonly minMidiNote: number; readonly maxMidiNote: number }): { left: string; width: string } {
  const whites: number[] = [];
  for (let midi = range.minMidiNote; midi <= range.maxMidiNote; midi += 1) if (WHITE_PCS.has(((midi % 12) + 12) % 12)) whites.push(midi);
  const nearest = (midi: number) => {
    let best = 0;
    let distance = Number.POSITIVE_INFINITY;
    for (const [index, white] of whites.entries()) {
      if (Math.abs(white - midi) < distance) { distance = Math.abs(white - midi); best = index; }
    }
    return best;
  };
  const first = nearest(Math.min(...notes));
  const last = nearest(Math.max(...notes));
  return { left: `${(first / Math.max(1, whites.length)) * 100}%`, width: `${((last - first + 1) / Math.max(1, whites.length)) * 100}%` };
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function TenTriadWarmupView(props: TenTriadWarmupViewProps) {
  const audio = useHarmonyLabAudio();
  const { bpm: commonBpm } = useGlobalBpm();
  const beatMs = 60_000 / commonBpm;
  const [file, setFile] = useState<HarmonyLabFile>();
  const [viewportHeight, setViewportHeight] = useState(() => typeof window === "undefined" ? 720 : window.innerHeight);
  useEffect(() => {
    const resize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const keyHeight = Math.max(180, Math.min(540, viewportHeight - 500));
  const [error, setError] = useState<string>();
  const [today, setToday] = useState(todayKey);
  const [order, setOrder] = useState<"chromatic" | "cof">("chromatic");
  const [mode, setMode] = useState<ViewMode>("arpeggio");
  const [hand, setHand] = useState<ViewHand>("both");
  const [repeats, setRepeats] = useState<TenTriadRepeats>(1);
  const [fingeringOn, setFingeringOn] = useState(true);
  const [auto, setAuto] = useState(() => readFlowAuto());
  const [session, setSession] = useState<TenTriadSession>(() => createTenTriadSession({
    key: props.initialKey, mode: "arpeggio", hand: "both", repeats: 1, sessionId: id(),
  }));
  const [completed, setCompleted] = useState(false);
  const [clean, setClean] = useState(true);
  const [streak, setStreak] = useState(() => flowStreak());
  const [heldCount, setHeldCount] = useState(() => heldNotes(defaultLiveMidiStore.getState().notes).length);
  const [tip, setTip] = useState<string>();
  const [dialog, setDialog] = useState(false);
  const [autoWaiting, setAutoWaiting] = useState(false);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const heldRef = useRef(new Set(heldNotes(defaultLiveMidiStore.getState().notes)));
  const completedRef = useRef(false);
  const recordedRef = useRef(false);
  const judgeTimer = useRef<ReturnType<typeof setTimeout>>();
  const onRecordedRef = useRef(props.onRecorded);
  onRecordedRef.current = props.onRecorded;

  const records = file?.tenTriadKeys ?? {};
  const key = session.key;
  const keyName = harmonyKeyName(key);
  const triads = useMemo(() => tenTriadsForKey(key), [key]);
  const current = triads[session.triadIndex] ?? triads[0]!;
  const expected = tenTriadExpected(session);
  const currentNotes = tenTriadCurrentNotes(session);
  const todayKeys = useMemo(() => tenTriadTodayClearKeys(records, today), [records, today]);
  const recommended = useMemo(() => nextTenTriadKey(key, order, records, today), [key, order, records, today]);

  const load = useCallback(() => {
    let alive = true;
    runtimeHarmonyLabRepository().load().then((loaded) => { if (alive) setFile(loaded); })
      .catch(() => { if (alive) setError("和声ラボの記録を読めませんでした。この記録はそのまま保持しています。"); });
    return () => { alive = false; };
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === "visible") setToday(todayKey()); };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = globalThis.setInterval(() => setToday(todayKey()), 60_000);
    return () => { document.removeEventListener("visibilitychange", onVisibility); globalThis.clearInterval(timer); };
  }, []);

  const restart = useCallback((next: Partial<Pick<TenTriadSession, "key">> = {}, options: { readonly eligible?: boolean } = {}) => {
    audio.stop();
    setCompleted(false);
    completedRef.current = false;
    recordedRef.current = false;
    setClean(true);
    setTip(undefined);
    setAutoWaiting(false);
    setSession((previous) => createTenTriadSession({
      key: next.key ?? previous.key,
      mode: previous.mode,
      hand: previous.hand,
      repeats: previous.repeats,
      sessionId: id(),
      sessionEligible: options.eligible ?? true,
    }));
  }, [audio]);

  const startWith = useCallback((next: { mode?: ViewMode; hand?: ViewHand; repeats?: TenTriadRepeats; key?: HarmonyKey }) => {
    const nextMode = next.mode ?? mode;
    const nextHand = next.hand ?? hand;
    const nextRepeats = next.repeats ?? repeats;
    setMode(nextMode); setHand(nextHand); setRepeats(nextRepeats);
    restart({ ...(next.key === undefined ? {} : { key: next.key }) });
    setSession((previous) => ({ ...previous, mode: nextMode, hand: nextHand, repeats: nextRepeats }));
  }, [mode, hand, repeats, restart]);

  useEffect(() => {
    sessionRef.current = { ...session, mode, hand, repeats };
  }, [session, mode, hand, repeats]);

  // One MIDI stream, the same as the 5度圏: arpeggio steps judge each Note On; chord steps judge the held set.
  useEffect(() => {
    const clearJudge = () => { if (judgeTimer.current !== undefined) clearTimeout(judgeTimer.current); judgeTimer.current = undefined; };
    const apply = (result: "pass" | "wrong" | "ignore", judged: TenTriadSession) => {
      if (result === "wrong") {
        setClean(false);
        flowStreakMiss();
        setStreak(0);
        setTip(undefined);
      } else if (result === "pass") {
        flowStreakHit();
        setStreak(flowStreak());
        setTip(undefined);
      }
      sessionRef.current = judged;
      setSession(judged);
      if (judged.complete) setCompleted(true);
    };
    const judgeHeld = () => {
      const current = sessionRef.current;
      if (completedRef.current || current.mode !== "chord") return;
      const held = [...heldRef.current].sort((left, right) => left - right);
      if (!held.length) return;
      const judged = judgeTenTriadChord(current, held);
      apply(judged.result, judged.session);
    };
    const unsubscribe = liveMidiService.subscribeBatches((batch) => {
      let changed = false;
      for (const event of batch.events) {
        if (event.status >= 160) continue;
        const down = event.status === 144 && event.data2 > 0;
        const up = event.status === 128 || (event.status === 144 && event.data2 === 0);
        if (down) {
          heldRef.current.add(event.data1);
          setHeldCount(heldRef.current.size);
          if (sessionRef.current.mode === "arpeggio") {
            const judged = judgeTenTriadNoteOn(sessionRef.current, event.data1);
            apply(judged.result, judged.session);
          }
          changed = true;
        } else if (up) {
          heldRef.current.delete(event.data1);
          setHeldCount(heldRef.current.size);
          changed = true;
        }
      }
      if (changed && sessionRef.current.mode === "chord" && !completedRef.current) {
        clearJudge();
        judgeTimer.current = setTimeout(() => { judgeTimer.current = undefined; judgeHeld(); }, SETTLE_MS);
      }
    });
    return () => { unsubscribe(); clearJudge(); };
  }, []);

  useEffect(() => {
    if (!props.connected) {
      heldRef.current.clear();
      setHeldCount(0);
    }
  }, [props.connected]);

  // Record the finished pass once; the 12-key dialog appears only on the 11 → 12 moment.
  useEffect(() => {
    if (!completed || recordedRef.current) return;
    recordedRef.current = true;
    completedRef.current = true;
    const before = tenTriadTodayClearKeys(records, today);
    const after = new Set(before).add(key);
    const reachedTwelve = tenTriadReachedTwelve(before, after);
    setDialog(reachedTwelve);
    runtimeHarmonyLabRepository().recordTenTriadCompletion({ key, sessionId: session.sessionId })
      .then((loaded) => {
        setFile(loaded);
        onRecordedRef.current?.(loaded);
        setToday(todayKey());
        const nowCleared = tenTriadTodayClearKeys(loaded.tenTriadKeys, todayKey());
        if (tenTriadReachedTwelve(before, nowCleared)) setDialog(true);
      })
      .catch(() => setTip("記録を保存できませんでした。弾いた内容はこの画面のまま残ります。"));
  }, [completed, records, today, key, session.sessionId]);

  useEffect(() => {
    if (!completed || dialog || !auto) return undefined;
    const next = nextTenTriadKey(key, order, records, today);
    if (!next.due) return undefined;
    setAutoWaiting(true);
    return () => setAutoWaiting(false);
  }, [completed, dialog, auto, key, order, records, today]);

  useEffect(() => {
    if (!autoWaiting) return undefined;
    const next = nextTenTriadKey(key, order, records, today);
    if (!next.due) { setAutoWaiting(false); return undefined; }
    const timer = globalThis.setTimeout(() => {
      setAutoWaiting(false);
      restart({ key: next.key });
    }, FLOW_AUTO_MS);
    const stop = () => { globalThis.clearTimeout(timer); setAutoWaiting(false); };
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("keydown", stop, { once: true });
    return () => {
      globalThis.clearTimeout(timer);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [autoWaiting, completed, dialog, auto, key, order, records, today, restart]);

  useEffect(() => {
    if (!completed || dialog) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='dialog']")) return;
      event.preventDefault();
      restart({ key: recommended.key });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [completed, dialog, recommended.key, restart]);

  const playModel = () => {
    const model = tenTriadsForKey(key);
    const steps: number[][] = [];
    if (mode === "chord") {
      for (const triad of model) {
        const right = [...triad.notes];
        const left = right.map((note) => note - 12);
        steps.push(hand === "left" ? left : hand === "right" ? right : [...left, ...right]);
      }
    } else {
      const indices = tenTriadArpeggioIndices(repeats);
      for (const triad of model) {
        for (const index of indices) {
          const note = triad.notes[index]!;
          steps.push(hand === "both" ? [note - 12, note] : hand === "left" ? [note - 12] : [note]);
        }
      }
    }
    void audio.playSequence("ten-triads-model", steps, { gapMs: mode === "chord" ? beatMs * 2 : beatMs / 3 });
  };

  const leftNotes = current.notes.map((note) => note - 12);
  const rightNotes = [...current.notes];
  const fingerLabels = useMemo(() => {
    if (!fingeringOn) return undefined;
    const labels = new Map<number, string>();
    const lh = leftNotes.map((note, index) => [note, String(current.leftFingers[index])] as const);
    const rh = rightNotes.map((note, index) => [note, String(current.rightFingers[index])] as const);
    if (hand !== "right") for (const [note, label] of lh) labels.set(note, label);
    if (hand !== "left") for (const [note, label] of rh) {
      const existing = labels.get(note);
      labels.set(note, existing ? `${existing}·${label}` : label);
    }
    return labels;
  }, [current, hand, fingeringOn, leftNotes, rightNotes]);

  const guideLeft = hand === "right" ? [] : leftNotes;
  const guideRight = hand === "left" ? [] : rightNotes;
  const guideAll = [...new Set([...guideLeft, ...guideRight])];
  const frameNotes = [...new Set([
    ...(hand === "right" ? [] : [leftNotes[0]!, leftNotes[3]!]),
    ...(hand === "left" ? [] : [rightNotes[0]!, rightNotes[3]!]),
  ])];
  const nextNotes = mode === "chord" ? [] : hand === "left" ? [expected.lh] : hand === "right" ? [expected.rh] : [expected.lh, expected.rh];
  const range = keyboardRange([...current.notes, ...currentNotes]);
  const steps = mode === "chord" ? 1 : tenTriadArpeggioIndices(repeats).length;
  const inputsDone = completed ? tenTriadInputCount(mode, repeats) : Math.min(tenTriadInputCount(mode, repeats), session.triadIndex * steps + (mode === "chord" ? 0 : session.stepIndex));
  const sequenceIndices = mode === "chord" ? [0, 1, 2, 3] : tenTriadArpeggioIndices(repeats);
  const vocabulary = hand === "both" ? "両手で" : hand === "right" ? "右手で" : "左手で";
  const missText = mode === "chord"
    ? `${vocabulary} ${current.noteNames.map((name) => name.replace(/-?\d+$/, "")).join("・")} を同時に押さえます`
    : hand === "both"
      ? `左手は ${formatNoteNameWithOctave(expected.lh, key)}、右手は ${formatNoteNameWithOctave(expected.rh, key)} を弾きます`
      : `${hand === "right" ? "右手" : "左手"}で ${formatNoteNameWithOctave(hand === "right" ? expected.rh : expected.lh, key)} を弾きます`;
  const total = tenTriadInputCount(mode, repeats);

  return (
    <section className="dojo hl tt-warmup" data-testid="ten-triad-warmup" data-key={key} data-mode={mode} data-hand={hand}>
      <div className="tt-head">
        <DojoBackButton label="和声ラボ" onBack={props.onBack} />
        <h1>10トライアドウォームアップ</h1>
        <span className="tt-head-space" />
        <span className="tt-today-legend"><b aria-hidden="true">✓</b> 今日クリア</span>
      </div>
      <div className="tt-head-row">
        <ol className="tt-keys" aria-label="12キーの選択">
          {TEN_TRIAD_KEYS.map((item) => {
            const cleared = todayKeys.has(item);
            return <li key={item}><button type="button" data-c={cleared || undefined} aria-pressed={item === key} aria-label={`${harmonyKeyName(item)}${cleared ? "・今日クリア" : ""}`} data-testid={`tt-key-${item}`} onClick={() => restart({ key: item })}><span>{harmonyKeyName(item)}</span>{cleared ? <i aria-hidden="true"><Check size={16} /></i> : null}</button></li>;
          })}
        </ol>
        <SegmentedControl size="compact" label="並び" options={orderOptions} value={order} onChange={(value) => { setOrder(value); restart(); }} />
      </div>

      {!props.connected ? <MidiRequiredNotice view={props.midiView} compact description="実技判定と記録には MIDI 接続が必要です。試聴と確認はこのまま使えます。" /> : null}
      {error ? <p role="status" className="hl-muted">{error}</p> : null}

      <div className="tt-row">
        <SegmentedControl size="compact" label="弾き方" options={modeOptions} value={mode} onChange={(value) => startWith({ mode: value })} />
        <SegmentedControl size="compact" label="手" options={handOptions} value={hand} onChange={(value) => startWith({ hand: value })} />
        <SegmentedControl size="compact" label="反復" options={repeatOptions.map((option) => ({ ...option, disabled: mode === "chord" }))} value={`${repeats}`} onChange={(value) => startWith({ repeats: Number(value) as TenTriadRepeats })} />
        <button type="button" className="hl-toggle" data-testid="tt-fingering" aria-pressed={fingeringOn} onClick={() => setFingeringOn((on) => !on)}>運指 {fingeringOn ? "ON" : "OFF"}</button>
        <Button variant="secondary" size="sm" onClick={() => restart()}>最初から</Button>
        <span className="hl-pill tt-count" data-testid="tt-inputs">入力 {inputsDone} / {total}</span>
      </div>

      <ol className="tt-cards" aria-label="10個のトライアド">
        {triads.map((triad, index) => {
          const intervals = TEN_TRIADS[index]!.intervals;
          const dotCount = mode === "chord" ? 0 : tenTriadArpeggioIndices(repeats).length;
          return <li key={triad.symbol + index}><button type="button" className="tt-card" data-role={triad.role} data-active={index === session.triadIndex || undefined} data-done={index < session.triadIndex || completed || undefined} data-miss={index === session.triadIndex && session.wrong || undefined} data-testid={`tt-card-${index}`} onClick={() => void audio.playSequence(`tt-card:${index}`, Array.from({ length: 6 }, (_, step) => [triad.notes[[0, 1, 2, 3, 2, 1][step]!]!]), { gapMs: beatMs / 3 })}>
            <span className="tt-card-top"><span className="tt-card-degree">{displayTenTriadDegree(triad.degreeLabel)}</span><span className="tt-card-inv">{triad.inversion}</span></span>
            <b>{triad.symbol}</b>
            <span className="tt-frame" aria-hidden="true">
              {Array.from({ length: 13 }, (_, cell) => <i key={cell} data-kind={cell === 0 || cell === 12 ? "frame" : intervals.includes(cell) ? "inner" : "off"} />)}
            </span>
            <span className="tt-dots" data-count={dotCount}>{Array.from({ length: dotCount }, (_, dot) => <i key={dot} data-on={index === session.triadIndex && dot <= session.stepIndex || undefined} />)}</span>
          </button></li>;
        })}
      </ol>

      {completed ? <div className="tt-clear" data-show="true" data-testid="tt-clear-band">
        <b>{clean ? "ノーミスで完走" : "完走"}</b>
        <span className="hl-muted">{`${keyName} の 10 個`}</span>
        <span className="tt-clear-space" />
        <Button variant="secondary" size="sm" onClick={() => restart()}>もう一度</Button>
        <Button variant={auto ? "primary" : "secondary"} size="sm" aria-pressed={auto} onClick={() => { const next = !auto; setAuto(next); writeFlowAuto(next); }}>自動で次へ</Button>
        <span className="tt-clear-note">{recommended.due ? null : "12 キーすべて今日クリアしています"}</span>
        <Button variant="primary" size="sm" className="hl-continue" onClick={() => restart({ key: recommended.key })}>{`次は ${harmonyKeyName(recommended.key)} →`}<span className="tt-enter">Enter</span></Button>
      </div> : <div className={`tt-now${session.wrong ? " tt-now-wrong" : ""}`} data-testid="tt-now" data-miss={session.wrong && heldCount > 0 || undefined}>
        <b>{current.symbol}</b>
        <span className="tt-note-row" aria-label="このトライアドの音">
          {sequenceIndices.map((noteIndex, index) => <span key={index} className="tt-note-chip" data-state={mode === "chord" ? "now" : index < session.stepIndex ? "done" : index === session.stepIndex ? "now" : "todo"}>{current.noteNames[noteIndex]!.replace(/-?\d+$/, "")}</span>)}
        </span>
        <span className="tt-now-space" />
        {session.wrong ? <span className="tt-miss" role="status">{heldCount > 0 ? <b className="hl-feedback-badge" data-status="wrong">もう一度</b> : null}<span className="tt-tip">{missText}</span></span> : null}
        {tip ? <span className="tt-tip" role="status">{tip}</span> : null}
        {streak >= 2 ? <span className="tt-streak" data-testid="tt-streak">{streak} 連続</span> : <span className="tt-streak" />}
      </div>}

      <div className="tt-keyboard" data-stage-fit-end="true">
        <div className="tt-keyboard-head">
          <span className="hl-muted"><i className="tt-dot" data-hand="left" aria-hidden="true" />左手</span>
          <span className="hl-muted"><i className="tt-dot" data-hand="right" aria-hidden="true" />右手</span>
          <span className="hl-muted">濃い色が内側の 2 音、薄い色がオクターブの枠、白い縁が次に弾く鍵</span>
          <span className="tt-keyboard-space" />
          <Button variant="secondary" size="sm" onClick={playModel}>お手本を聴く</Button>
        </div>
        <div className="tt-bracket-lines" aria-hidden="true">
          {hand !== "right" ? <span data-hand="left" style={bracketSpan(leftNotes, range)}><b>左手の枠 5–1</b></span> : null}
          {hand !== "left" ? <span data-hand="right" style={bracketSpan(rightNotes, range)}><b>右手の枠 1–5</b></span> : null}
        </div>
        <PracticeKeyboard
          appearance="dojo"
          hideLegend
          compactSummary
          octaveConvention="scientific"
          colorGuideHands
          guideTint
          showGuideDots={false}
          fillHeight
          frameNotes={frameNotes}
          nextGuideNotes={nextNotes}
          range={range}
          guideNotes={guideAll}
          leftHandGuideNotes={guideLeft}
          rightHandGuideNotes={guideRight}
          allowedPitchClasses={[]}
          requiredPitchClasses={[]}
          interactionMode="neutral-monitor"
          level={1}
          matchState={completed ? "match" : "empty"}
          {...(fingerLabels === undefined ? {} : { fingerLabels })}
          dojoHeight={keyHeight}
        />
      </div>

      {dialog ? <WarmupCompleteDialog kind="ten-triads" title="全部のキーで、10 個のトライアドを弾き切りました" count={120} unit="トライアド" keys={TEN_TRIAD_KEYS.map((item) => harmonyKeyName(item))} onClose={() => setDialog(false)} onAgain={() => { setDialog(false); restart({ key: TEN_TRIAD_KEYS[0]! }); }} onNext={() => { setDialog(false); props.onBack(); }} /> : null}
    </section>
  );
}

let sequence = 0;
function id(): string {
  sequence += 1;
  return `ten-triads-${Date.now().toString(36)}-${sequence}`;
}
