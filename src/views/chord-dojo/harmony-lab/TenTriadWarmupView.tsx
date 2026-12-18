import { KeysStudioCover } from "../KeysStudioArt";
import { nextExtraRoundKey } from "./warmupExtraRound";
import { tallMarkScale } from "../tallKeyHeight";
import { useWarmupLayout, WarmupHeader, WarmupProgress, WarmupPhrase, WarmupNext } from "./WarmupLayout";
import { setHarmonyLabFile, useHarmonyLabFile } from "./harmonyLabFileStore";
import { Check } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SegmentedControl } from "../../../components/ui";
import { Button } from "../../../components/ui";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { ModelButton, useWarmupModel, warmupPosition } from "./WarmupModel";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { defaultLiveMidiStore } from "../../../liveMidi/defaultLiveMidiStore";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import { heldNotes } from "../../../domain/liveMidi";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import type { HarmonyKey, HarmonyLabFile } from "../../../domain/harmonyLab/types";
import {
  TEN_TRIAD_KEYS, TEN_TRIADS, tenTriadOrder, type TenTriadMode, type TenTriadHand, type TenTriadRepeats,
  type TenTriadSession, createTenTriadSession, judgeTenTriadChord, judgeTenTriadNoteOn,
  nextTenTriadKey, tenTriadArpeggioIndices, tenTriadCurrentNotes,
  tenTriadExpected, tenTriadGuideNotes, tenTriadInputCount, tenTriadReachedTwelve, tenTriadTodayClearKeys, tenTriadsForKey,
  displayTenTriadDegree,
} from "../../../domain/harmonyLab/tenTriads";
import { harmonyKeyName, formatNoteNameWithOctave } from "../../../domain/harmonyLab/spelling";
import { flowStreak, flowStreakHit, flowStreakMiss, readFlowAuto, writeFlowAuto, FLOW_AUTO_MS } from "./harmonyLabFlow";
import { triadModel } from "./warmupModelPlayback";
import { WarmupCompleteDialog, WarmupKeyStamp } from "./WarmupCompleteDialog";
import { DojoBackButton } from "../DojoBackButton";
import "./harmonyLab.css";
import "./warmupLayout.css";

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
  // Keep the normal four-octave view steady, expanding for a custom pair outside it.
  const min = Math.min(36, Math.floor(Math.min(...notes) / 12) * 12);
  const max = Math.max(84, Math.ceil(Math.max(...notes) / 12) * 12);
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
  const { model, step, stop, toggle } = useWarmupModel("ten-triads-model");
  const { file, error } = useHarmonyLabFile();
  const [today, setToday] = useState(todayKey);
  const [order, setOrder] = useState<"chromatic" | "cof">("chromatic");
  const [mode, setMode] = useState<ViewMode>("arpeggio");
  const [hand, setHand] = useState<ViewHand>("both");
  const [repeats, setRepeats] = useState<TenTriadRepeats>(2);
  const [fingeringOn, setFingeringOn] = useState(true);
  const [auto, setAuto] = useState(() => readFlowAuto());
  const [session, setSession] = useState<TenTriadSession>(() => createTenTriadSession({
    key: props.initialKey, mode: "arpeggio", hand: "both", repeats: 2, sessionId: id(),
  }));
  const [completed, setCompleted] = useState(false);
  const [clean, setClean] = useState(true);
  const [streak, setStreak] = useState(() => flowStreak());
  const [heldCount, setHeldCount] = useState(() => heldNotes(defaultLiveMidiStore.getState().notes).length);
  const [tip, setTip] = useState<string>();
  const extraRound = useRef<Set<HarmonyKey>>();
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
  const { preview, currentCard, noteInCard, progressCard } = warmupPosition(model, step, session.triadIndex, session.stepIndex);
  const chord = mode === "chord";
  const current = triads[currentCard] ?? triads[0]!;
  const expected = tenTriadExpected(session);
  const currentNotes = tenTriadCurrentNotes(session);
  const todayKeys = useMemo(() => tenTriadTodayClearKeys(records, today), [records, today]);
  const nextTarget = useCallback(() => extraRound.current
    ? nextExtraRoundKey(key, tenTriadOrder(order), extraRound.current)
    : nextTenTriadKey(key, order, records, today), [key, order, records, today]);
  const recommended = nextTarget();

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === "visible") setToday(todayKey()); };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = globalThis.setInterval(() => setToday(todayKey()), 60_000);
    return () => { document.removeEventListener("visibilitychange", onVisibility); globalThis.clearInterval(timer); };
  }, []);

  const restart = useCallback((next: Partial<Pick<TenTriadSession, "key">> = {}, options: { readonly eligible?: boolean } = {}) => {
    stop();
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
  }, [stop]);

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
          stop();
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
  }, [stop]);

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
    const extra = extraRound.current;
    if (extra) {
      const wasIncomplete = extra.size < TEN_TRIAD_KEYS.length;
      extra.add(key);
      setDialog(wasIncomplete && extra.size === TEN_TRIAD_KEYS.length);
    } else setDialog(tenTriadReachedTwelve(before, after));
    runtimeHarmonyLabRepository().recordTenTriadCompletion({ key, sessionId: session.sessionId })
      .then((loaded) => {
        setHarmonyLabFile(loaded);
        onRecordedRef.current?.(loaded);
        setToday(todayKey());
        const nowCleared = tenTriadTodayClearKeys(loaded.tenTriadKeys, todayKey());
        if (!extra && !extraRound.current && tenTriadReachedTwelve(before, nowCleared)) setDialog(true);
      })
      .catch(() => setTip("記録を保存できませんでした。弾いた内容はこの画面のまま残ります。"));
  }, [completed, records, today, key, session.sessionId]);

  useEffect(() => {
    if (!completed || dialog || !auto) return undefined;
    const next = nextTarget();
    if (!next.due) return undefined;
    setAutoWaiting(true);
    return () => setAutoWaiting(false);
  }, [completed, dialog, auto, nextTarget]);

  useEffect(() => {
    if (!autoWaiting || dialog) return undefined;
    const next = nextTarget();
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
  }, [autoWaiting, dialog, nextTarget, restart]);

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

  const { leftNotes, rightNotes } = tenTriadGuideNotes(session, currentCard);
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
  const range = keyboardRange([...leftNotes, ...rightNotes, ...currentNotes]);
  const steps = mode === "chord" ? 1 : tenTriadArpeggioIndices(repeats).length;
  const inputsDone = completed ? tenTriadInputCount(mode, repeats) : Math.min(tenTriadInputCount(mode, repeats), session.triadIndex * steps + (mode === "chord" ? 0 : session.stepIndex));
  const sequenceIndices = chord ? [0, 1, 2, 3] : tenTriadArpeggioIndices(repeats);
  const vocabulary = hand === "both" ? "両手で" : hand === "right" ? "右手で" : "左手で";
  const missText = mode === "chord"
    ? `${vocabulary} ${current.noteNames.map((name) => name.replace(/-?\d+$/, "")).join("・")} を同時に押さえます`
    : hand === "both"
      ? `左手は ${formatNoteNameWithOctave(expected.lh, key)}、右手は ${formatNoteNameWithOctave(expected.rh, key)} を弾きます`
      : `${hand === "right" ? "右手" : "左手"}で ${formatNoteNameWithOctave(hand === "right" ? expected.rh : expected.lh, key)} を弾きます`;
  const total = tenTriadInputCount(mode, repeats);

  const { stage, keyHeight } = useWarmupLayout(!!file, props.connected);
  if (!file) return <section className="dojo hl">
    <DojoBackButton label="Chord Dojo" onBack={props.onBack} />
    {error && <p role="status" className="hl-error">{error}</p>}
  </section>;
  return (
    <section ref={stage} className="dojo hl wu tt-warmup" data-preview={preview || undefined} data-testid="ten-triad-warmup" data-key={key} data-mode={mode} data-hand={hand}>
      <WarmupHeader kind="tt" onBack={props.onBack}
        heading={<h1><KeysStudioCover family="lab" /> 10トライアドウォームアップ</h1>}
        restart={() => restart()}>
        <SegmentedControl size="compact" label="弾き方" options={modeOptions} value={mode} onChange={(value) => startWith({ mode: value })} />
        <SegmentedControl size="compact" label="手" options={handOptions} value={hand} onChange={(value) => startWith({ hand: value })} />
        <SegmentedControl size="compact" label="反復" options={repeatOptions.map((option) => ({ ...option, disabled: mode === "chord" }))} value={`${repeats}`} onChange={(value) => startWith({ repeats: Number(value) as TenTriadRepeats })} />
        <button type="button" className="hl-toggle" data-testid="tt-fingering" aria-pressed={fingeringOn} onClick={() => setFingeringOn((on) => !on)}>運指 {fingeringOn ? "ON" : "OFF"}</button>
      </WarmupHeader>
      <div className="tt-head-row">
        <ol className="tt-keys" aria-label="12キーの選択">
          {tenTriadOrder(order).map((item) => {
            const cleared = todayKeys.has(item);
            return <li key={item}><button type="button" data-c={cleared || undefined} aria-pressed={item === key} aria-label={`${harmonyKeyName(item)}${cleared ? "・今日クリア" : ""}`} data-testid={`tt-key-${item}`} onClick={() => restart({ key: item })}><span>{harmonyKeyName(item)}</span>{cleared ? <i aria-hidden="true"><Check size={16} /></i> : null}</button></li>;
          })}
        </ol>
        <SegmentedControl size="compact" label="並び" options={orderOptions} value={order} onChange={(value) => { setOrder(value); restart(); }} />
      </div>
      {!props.connected ? <MidiRequiredNotice view={props.midiView} compact description="実技判定と記録には MIDI 接続が必要です。試聴と確認はこのまま使えます。" /> : null}
      {error ? <p role="status" className="hl-muted">{error}</p> : null}
      <WarmupProgress kind="tt" title={keyName + " の10トライアド"} done={inputsDone} total={total} today={todayKeys.size} playing={!!model} />

      <ol key={`${key}/${mode}/${hand}`} className="tt-cards" aria-label="10個のトライアド">
        {triads.map((triad, index) => {
          const intervals = TEN_TRIADS[index]!.intervals;
          const dotCount = chord ? 0 : sequenceIndices.length;
          const active = index === currentCard;
          const practice = preview && !completed && index === session.triadIndex;
          const dotIndex = active ? noteInCard : practice ? session.stepIndex : -1;
          return <li key={triad.symbol + index}><button type="button" className="tt-card" data-role={triad.role}
            aria-label={`${triad.symbol} を試聴`} aria-pressed={preview && active} aria-current={practice ? "step" : undefined}
            data-active={active || undefined} data-done={index < progressCard || (completed && (!model || preview)) || undefined}
            data-miss={!model && active && session.wrong || undefined} data-testid={`tt-card-${index}`}
            onClick={() => toggle(triadModel(session, index))}>
            <span className="tt-card-top"><span className="tt-card-degree">{displayTenTriadDegree(triad.degreeLabel)}</span><span className="tt-card-inv">{triad.inversion}</span></span>
            <b data-long={triad.symbol.length > 7 || undefined}>{triad.symbol}</b>
            <span className="tt-frame" aria-hidden="true">
              {Array.from({ length: 13 }, (_, cell) => <i key={cell} data-sounding={active && noteInCard >= 0 && (chord ? intervals.includes(cell) : intervals[sequenceIndices[noteInCard]!] === cell) || undefined} data-kind={cell === 0 || cell === 12 ? "frame" : intervals.includes(cell) ? "inner" : "off"} />)}
            </span>
            <span className="tt-dots" data-count={dotCount}>{Array.from({ length: dotCount }, (_, dot) => <i key={dot} data-on={dot <= dotIndex || undefined} />)}</span>
          </button></li>;
        })}
      </ol>

      {completed && !model ? <div className="tt-clear" data-show="true" data-testid="tt-clear-band">
        <b className="wu-completed-caption"><WarmupKeyStamp />{clean ? "ノーミスで完走" : "完走"}</b>
        <span className="hl-muted">{`${keyName} の 10 個`}</span>
        <span className="tt-clear-space" />
        <Button variant="secondary" size="sm" onClick={() => restart()}>もう一度</Button>
        <Button variant={auto ? "primary" : "secondary"} size="sm" aria-pressed={auto} onClick={() => { const next = !auto; setAuto(next); writeFlowAuto(next); }}>自動で次へ</Button>
        <span className="tt-clear-note">{recommended.due ? null : "12 キーすべて今日クリアしています"}</span>
        <Button variant="primary" size="sm" className="hl-continue" onClick={() => restart({ key: recommended.key })}>{`次は ${harmonyKeyName(recommended.key)} →`}<span className="tt-enter">Enter</span></Button>
      </div> : <div className={`tt-now${!model && session.wrong ? " tt-now-wrong" : ""}`} data-testid="tt-now" data-miss={!model && session.wrong && heldCount > 0 || undefined}>
        <div className="wu-current">
          <strong data-long={current.symbol.length > 5 || undefined}>{current.symbol}</strong>
          <span>{displayTenTriadDegree(current.degreeLabel)} {current.inversion === "基本" ? "基本形" : current.inversion === "1転" ? "第1転回形" : "第2転回形"}</span>
        </div>
        <WarmupPhrase triads notes={sequenceIndices.map(i => i === 0 || i === 3 ? keyName : current.noteNames[i]!.replace(/-?\d+$/, ""))}
          hand={hand} active={noteInCard} chord={chord && noteInCard >= 0} fingering={fingeringOn}
          left={sequenceIndices.map(i => current.leftFingers[i]!)} right={sequenceIndices.map(i => current.rightFingers[i]!)} />
        {preview
          ? <WarmupNext label={completed ? "練習完了" : "練習位置"} value={completed ? keyName : triads[session.triadIndex]!.symbol} />
          : <WarmupNext label={triads[currentCard + 1] ? "次のコード" : "次のキー"}
              value={triads[currentCard + 1]?.symbol ?? harmonyKeyName(recommended.key)} />}
        <div className="wu-feedback">
          {!model && session.wrong ? <span className="tt-miss" role="status">{heldCount > 0 ? <b className="hl-feedback-badge" data-status="wrong">もう一度</b> : null}<span className="tt-tip">{missText}</span></span> : null}
          {tip ? <span className="tt-tip" role="status">{tip}</span> : null}
          {streak >= 2 ? <span className="tt-streak" data-testid="tt-streak">{streak} 連続</span> : <span className="tt-streak" />}
        </div>
      </div>}

      <div className="tt-keyboard" data-model={model ? true : undefined} data-stage-fit-end="true">
        <div className="tt-keyboard-head">
          <span className="hl-muted"><i className="tt-dot" data-hand="left" aria-hidden="true" />左手</span>
          <span className="hl-muted"><i className="tt-dot" data-hand="right" aria-hidden="true" />右手</span>
          <span className="hl-muted">濃い色が内側の 2 音、薄い色がオクターブの枠、白い縁が{model ? "鳴っている鍵" : "次に弾く鍵"}</span>
          <span className="tt-keyboard-space" />
          <ModelButton playing={!!model} onClick={() => toggle(triadModel(session))} />
        </div>
        <div className="tt-bracket-lines" aria-hidden="true">
          {hand !== "right" ? <span data-hand="left" style={bracketSpan(leftNotes, range)}><b>左手の枠 5–1</b></span> : null}
          {hand !== "left" ? <span data-hand="right" style={bracketSpan(rightNotes, range)}><b>右手の枠 1–5</b></span> : null}
        </div>
        <div data-key-bed>
          <PracticeKeyboard
            appearance="dojo" studioGuideFill
            hideLegend
            compactSummary
            octaveConvention="scientific"
            colorGuideHands
            guideTint
            showGuideDots={false}
            fillHeight
            frameNotes={frameNotes}
            nextGuideNotes={model ? step?.pitches ?? [] : nextNotes}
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
            {...(keyHeight > 150 ? { markScale: tallMarkScale(keyHeight * 128 / 150) } : {})}
          />
        </div>
      </div>

      {dialog ? <WarmupCompleteDialog kind="ten-triads"
        count={triads.length * TEN_TRIAD_KEYS.length} unit="トライアド"
        summary={`${triads.length} の形 × ${TEN_TRIAD_KEYS.length} キー`}
        entries={TEN_TRIAD_KEYS.map((item) => ({ label: harmonyKeyName(item) }))}
        onClose={() => setDialog(false)}
        onAgain={() => { extraRound.current = new Set(); setDialog(false); restart({ key: TEN_TRIAD_KEYS[0]! }); }}
        onNext={() => { setDialog(false); props.onBack(); }}
      /> : null}
    </section>
  );
}

let sequence = 0;
function id(): string {
  sequence += 1;
  return `ten-triads-${Date.now().toString(36)}-${sequence}`;
}
