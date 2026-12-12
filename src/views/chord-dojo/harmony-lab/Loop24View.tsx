import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, SegmentedControl } from "../../../components/ui";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { useGlobalBpm } from "../../../components/GlobalBpmProvider";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import type { HarmonyLabFile } from "../../../domain/harmonyLab/types";
import {
  LOOP24_KEYS, LOOP24_LEFT_FINGERS, LOOP24_POSITIONS, LOOP24_RIGHT_FINGERS, createLoop24Session,
  judgeLoop24NoteOn, localDateKey, loop24LongKeyName, loop24NoteName, loop24Offsets, loop24ShortKeyName, loop24TodayClearKeys,
  type Loop24Hand, type Loop24Mode, type Loop24Session,
} from "../../../domain/harmonyLab/loop24";
import { useHarmonyLabAudio } from "./harmonyLabAudio";
import { WarmupCompleteDialog } from "./WarmupCompleteDialog";
import { DojoBackButton } from "../DojoBackButton";
import "./harmonyLab.css";

export interface Loop24ViewProps {
  readonly initialKeyIndex: number;
  readonly initialMode?: Loop24Mode;
  readonly midiView: MidiConnectionView;
  readonly connected: boolean;
  readonly onBack: () => void;
  readonly onRecorded?: (file: HarmonyLabFile) => void;
}

const modeOptions: { value: Loop24Mode; label: string }[] = [
  { value: "learn", label: "覚える" }, { value: "loop", label: "まわす" },
];
const handOptions: { value: Loop24Hand; label: string }[] = [
  { value: "right", label: "右手" }, { value: "left", label: "左手" }, { value: "both", label: "両手" },
];

const KEYBOARD_RANGE = { minMidiNote: 33, maxMidiNote: 84 };
const MODE_STORAGE = "loop-vault:harmony-lab-loop24-mode:v1";
const GUIDE_STORAGE = "loop-vault:harmony-lab-loop24-guide:v1";
const FINGER_STORAGE = "loop-vault:harmony-lab-loop24-fingering:v1";
const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

function stored(key: string, fallback: string, valid: (value: string) => boolean): string {
  if (typeof window === "undefined") return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value !== null && valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
const isMode = (value: string): boolean => value === "learn" || value === "loop";
const isOn = (value: string): boolean => value === "on" || value === "off";

function cardBadge(keyIndex: number, card: number): { label: string; tone: "f3" | "lead" | "ant" } | undefined {
  if (card === 4 || card === 6) return { label: "中指に替える", tone: "f3" };
  if (LOOP24_KEYS[keyIndex]!.tonality === "minor" && card === 5) return { label: "導音", tone: "lead" };
  if (LOOP24_KEYS[keyIndex]!.tonality === "minor" && card === 7) return { label: "次の調", tone: "ant" };
  return undefined;
}

function keyboardRange(notes: readonly number[]) {
  let min = Math.min(KEYBOARD_RANGE.minMidiNote, ...notes);
  let max = Math.max(KEYBOARD_RANGE.maxMidiNote, ...notes);
  while (min < KEYBOARD_RANGE.minMidiNote) { min += 12; max += 12; }
  while (max > KEYBOARD_RANGE.maxMidiNote) { min -= 12; max -= 12; }
  return { minMidiNote: Math.max(0, min), maxMidiNote: Math.min(127, max) };
}

function bracketSpan(notes: readonly number[], range: { readonly minMidiNote: number; readonly maxMidiNote: number }): { left: string; width: string } {
  const whites: number[] = [];
  for (let midi = range.minMidiNote; midi <= range.maxMidiNote; midi += 1) if (WHITE_PCS.has(((midi % 12) + 12) % 12)) whites.push(midi);
  const nearestWhite = (midi: number) => {
    let best = 0;
    let distance = Number.POSITIVE_INFINITY;
    for (const [index, white] of whites.entries()) {
      if (Math.abs(white - midi) < distance) { distance = Math.abs(white - midi); best = index; }
    }
    return best;
  };
  const first = nearestWhite(Math.min(...notes));
  const last = nearestWhite(Math.max(...notes));
  return { left: `${(first / Math.max(1, whites.length)) * 100}%`, width: `${((last - first + 1) / Math.max(1, whites.length)) * 100}%` };
}

function loop24WrongText(session: Loop24Session): string {
  const key = LOOP24_KEYS[session.keyIndex]!;
  const card = Math.floor(session.stepIndex / 4);
  const offset = loop24Offsets(key)[card]?.[session.stepIndex % 4] ?? 0;
  const name = loop24NoteName(key, card, offset, (session.anchorLow ?? session.position.lowMidi) + offset).replace(/-?\d+$/, "");
  const rightFinger = LOOP24_RIGHT_FINGERS[card]?.[session.stepIndex % 4] ?? "";
  const leftFinger = LOOP24_LEFT_FINGERS[card]?.[session.stepIndex % 4] ?? "";
  if (session.hand === "both") return `右手は ${rightFinger}、左手は ${leftFinger} の指で ${name} を弾きます`;
  return `${session.hand === "right" ? "右手" : "左手"}の ${session.hand === "right" ? rightFinger : leftFinger} の指で ${name} を弾きます`;
}

let sequence = 0;
function id(): string {
  sequence += 1;
  return `loop24-${Date.now().toString(36)}-${sequence}`;
}

export function Loop24View(props: Loop24ViewProps) {
  const audio = useHarmonyLabAudio();
  const { bpm } = useGlobalBpm();
  const beatMs = 60_000 / bpm;
  const [file, setFile] = useState<HarmonyLabFile>();
  const [error, setError] = useState<string>();
  const [mode, setMode] = useState<Loop24Mode>(() => (props.initialMode ?? stored(MODE_STORAGE, "learn", isMode)) as Loop24Mode);
  const [hand, setHand] = useState<Loop24Hand>("both");
  const [guide, setGuide] = useState(() => stored(GUIDE_STORAGE, "on", isOn) === "on");
  const [fingering, setFingering] = useState(() => stored(FINGER_STORAGE, "on", isOn) === "on");
  const [session, setSession] = useState<Loop24Session>(() => createLoop24Session({
    keyIndex: props.initialKeyIndex, mode: props.initialMode ?? (stored(MODE_STORAGE, "learn", isMode) as Loop24Mode), hand: "both", sessionId: id(),
  }));
  const [wrongText, setWrongText] = useState<string>();
  const [flashCard, setFlashCard] = useState<number>();
  const [flashKey, setFlashKey] = useState<number>();
  const [dialog, setDialog] = useState(false);
  const [today, setToday] = useState(localDateKey);
  const [viewportHeight, setViewportHeight] = useState(() => typeof window === "undefined" ? 720 : window.innerHeight);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const recordedRef = useRef<string>();
  const onRecordedRef = useRef(props.onRecorded);
  onRecordedRef.current = props.onRecorded;
  const heldRef = useRef(new Set<number>());

  useEffect(() => {
    let alive = true;
    runtimeHarmonyLabRepository().load().then((loaded) => { if (alive) setFile(loaded); })
      .catch(() => { if (alive) setError("和声ラボの記録を読めませんでした。この記録はそのまま保持しています。"); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const resize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", resize);
    const timer = globalThis.setInterval(() => setToday(localDateKey()), 60_000);
    const visibility = () => { if (document.visibilityState === "visible") setToday(localDateKey()); };
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("resize", resize); globalThis.clearInterval(timer); document.removeEventListener("visibilitychange", visibility); };
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(MODE_STORAGE, mode); } catch { /* a private window can refuse the preference */ }
  }, [mode]);
  useEffect(() => {
    try { window.localStorage.setItem(GUIDE_STORAGE, guide ? "on" : "off"); } catch { /* same */ }
  }, [guide]);
  useEffect(() => {
    try { window.localStorage.setItem(FINGER_STORAGE, fingering ? "on" : "off"); } catch { /* same */ }
  }, [fingering]);

  const records = file?.loop24Keys ?? {};
  const todayKeys = useMemo(() => loop24TodayClearKeys(records, today), [records, today]);
  const key = LOOP24_KEYS[session.keyIndex]!;
  const nextKey = LOOP24_KEYS[(session.keyIndex + 1) % 24]!;
  const nextPosition = LOOP24_POSITIONS[(session.keyIndex + 1) % 24]!;
  const keyPosition = session.position;
  const offsets = loop24Offsets(key)[Math.floor(session.stepIndex / 4)]!;
  const noteInCard = session.stepIndex % 4;
  const expected = {
    low: (session.anchorLow ?? keyPosition.lowMidi) + offsets[noteInCard]!,
    high: (session.anchorHigh ?? keyPosition.highMidi) + offsets[noteInCard]!,
  };
  const positionNotes = useMemo(() => {
    const low = session.anchorLow ?? keyPosition.lowMidi;
    const high = session.anchorHigh ?? keyPosition.highMidi;
    const leftBase = keyPosition.lowHand === "left" ? low : high;
    const rightBase = keyPosition.lowHand === "right" ? low : high;
    return {
      left: hand === "right" ? [] : offsets.map((offset) => leftBase + offset),
      right: hand === "left" ? [] : offsets.map((offset) => rightBase + offset),
    };
  }, [hand, keyPosition.highMidi, keyPosition.lowHand, keyPosition.lowMidi, offsets, session.anchorHigh, session.anchorLow]);
  const guideNotes = guide ? positionNotes : { left: [] as number[], right: [] as number[] };

  const range = useMemo(() => keyboardRange([...positionNotes.left, ...positionNotes.right, expected.low, expected.high]), [positionNotes.left, positionNotes.right, expected.low, expected.high]);
  const keyHeight = Math.max(190, Math.min(560, viewportHeight - 482));
  const todayCount = todayKeys.size;

  const restart = useCallback((next: { keyIndex?: number; mode?: Loop24Mode; hand?: Loop24Hand } = {}) => {
    audio.stop();
    setWrongText(undefined);
    setFlashCard(undefined);
    setFlashKey(undefined);
    setSession(() => createLoop24Session({
      keyIndex: next.keyIndex ?? sessionRef.current.keyIndex,
      mode: next.mode ?? sessionRef.current.mode,
      hand: next.hand ?? sessionRef.current.hand,
      sessionId: id(),
    }));
  }, [audio]);

  const recordKey = useCallback((keyIndex: number) => {
    const keyId = `${LOOP24_KEYS[keyIndex]!.keyPc}:${LOOP24_KEYS[keyIndex]!.tonality}`;
    if (recordedRef.current === keyId) return;
    recordedRef.current = keyId;
    const before = loop24TodayClearKeys(records, today);
    if (before.size === 23 && !before.has(keyId)) setDialog(true);
    runtimeHarmonyLabRepository().recordLoop24KeyCompletion({ keyId, sessionId: sessionRef.current.sessionId })
      .then((loaded) => {
        setFile(loaded);
        onRecordedRef.current?.(loaded);
        setToday(localDateKey());
        if (loop24TodayClearKeys(loaded.loop24Keys).size === 24 && before.size === 23) setDialog(true);
      })
      .catch(() => setError("記録を保存できませんでした。この画面の記録はそのまま残ります。"));
  }, [records, today]);

  useEffect(() => {
    const unsubscribe = liveMidiService.subscribeBatches((batch) => {
      for (const event of batch.events) {
        if (event.status >= 160) continue;
        const down = event.status === 144 && event.data2 > 0;
        const up = event.status === 128 || (event.status === 144 && event.data2 === 0);
        if (up) {
          heldRef.current.delete(event.data1);
          if (heldRef.current.size === 0 && sessionRef.current.wrong) {
            const cleared = { ...sessionRef.current, wrong: false };
            sessionRef.current = cleared;
            setSession(cleared);
          }
          continue;
        }
        if (!down) continue;
        heldRef.current.add(event.data1);
        const current = sessionRef.current;
        const judged = judgeLoop24NoteOn(current, event.data1);
        sessionRef.current = judged.session;
        setSession(judged.session);
        if (judged.result === "wrong") {
          setWrongText(loop24WrongText(current));
        } else if (judged.result === "pass") {
          setWrongText(undefined);
          setFlashCard(current.stepIndex % 4 === 3 ? Math.floor(current.stepIndex / 4) : undefined);
          if (judged.keyCompleted) {
            setFlashKey(current.keyIndex);
            if (current.mode === "loop") recordKey(current.keyIndex);
          }
        }
      }
    });
    return unsubscribe;
  }, [recordKey]);

  const inputsDone = session.stepIndex;
  const currentCard = Math.floor(session.stepIndex / 4);
  const guideAll = guide ? [...new Set([...guideNotes.left, ...guideNotes.right])] : [];
  const nextNotes = guide ? (hand === "left" ? [expected.low] : hand === "right" ? [expected.high] : [expected.low, expected.high]) : [];
  const fingerLabels = useMemo(() => {
    if (!fingering || !guide) return undefined;
    const labels = new Map<number, string>();
    if (hand !== "right") guideNotes.left.forEach((note, index) => labels.set(note, String(LOOP24_LEFT_FINGERS[currentCard]?.[index] ?? "")));
    if (hand !== "left") guideNotes.right.forEach((note, index) => {
      const existing = labels.get(note);
      const finger = String(LOOP24_RIGHT_FINGERS[currentCard]?.[index] ?? "");
      labels.set(note, existing ? `${existing}·${finger}` : finger);
    });
    return labels;
  }, [currentCard, fingering, guide, guideNotes.left, guideNotes.right, hand]);

  const playModel = () => {
    const steps: number[][] = [];
    for (let card = 0; card < 8; card += 1) {
      for (const offset of loop24Offsets(key)[card]!) {
        const low = (session.anchorLow ?? keyPosition.lowMidi) + offset;
        const high = (session.anchorHigh ?? keyPosition.highMidi) + offset;
        steps.push(hand === "left" ? [low] : hand === "right" ? [high] : [low, high]);
      }
    }
    void audio.playSequence("loop24-model", steps, { gapMs: beatMs / 4 });
  };

  return (
    <section className="dojo hl lp-warmup" data-testid="loop24-view" data-key-index={session.keyIndex} data-mode={session.mode}>
      <div className="lp-head">
        <DojoBackButton label="和声ラボ" onBack={props.onBack} />
        <span className="lp-title-bar" aria-hidden="true" />
        <h1>24調ループ</h1>
        <span className="lp-modenote">{session.mode === "learn" ? "覚える · この調をくり返します（記録なし）" : "まわす · 止まらずに次の調へ"}</span>
        <span className="lp-head-space" />
        <span className="hl-muted"><span className="lp-check">✓</span> 今日クリア <b data-testid="lp-today-count">{todayCount}</b> / 24</span>
        <span className="hl-muted"><span className="lp-swap-key">⇅</span> 左右を入れ替える調</span>
      </div>

      <div className="lp-row">
        <SegmentedControl size="compact" label="モード" options={modeOptions} value={mode} onChange={(value) => { setMode(value); restart({ mode: value }); }} />
        <SegmentedControl size="compact" label="手" options={handOptions} value={hand} onChange={(value) => { setHand(value); restart({ hand: value }); }} />
        <button type="button" className="hl-toggle lp-toggle" data-testid="lp-guide" aria-pressed={guide} onClick={() => setGuide((on) => !on)}>ガイド {guide ? "ON" : "OFF"}</button>
        <button type="button" className="hl-toggle lp-toggle" data-testid="lp-fingering" aria-pressed={fingering} onClick={() => setFingering((on) => !on)}>運指 {fingering ? "ON" : "OFF"}</button>
        <Button variant="secondary" size="sm" onClick={() => restart()}>最初から</Button>
        <span className="hl-pill lp-count" data-testid="lp-inputs">この調 {inputsDone} / 32</span>
      </div>

      <div className="lp-track" role="group" aria-label="24の調">
        {LOOP24_KEYS.map((item, index) => {
          const cleared = todayKeys.has(item.id);
          return <button
            key={item.id}
            type="button"
            data-testid={`lp-key-${index}`}
            data-c={cleared || undefined}
            data-next={session.mode === "loop" && index === (session.keyIndex + 1) % 24 || undefined}
            data-swap={hand === "both" && LOOP24_POSITIONS[index]!.swapped || undefined}
            data-flash={flashKey === index || undefined}
            aria-pressed={index === session.keyIndex}
            aria-label={`${loop24LongKeyName(item)}${cleared ? "・今日クリア" : ""}${index === session.keyIndex ? "・今日の調" : ""}`}
            onClick={() => restart({ keyIndex: index })}
          >{loop24ShortKeyName(item)}</button>;
        })}
      </div>

      <div className="lp-cards">
        {Array.from({ length: 8 }, (_, card) => {
          const cardOffsets = loop24Offsets(key)[card]!;
          const badge = cardBadge(session.keyIndex, card);
          const done = card < currentCard;
          const current = card === currentCard;
          return <button type="button" key={card} className="lp-card" aria-label={`${card + 1}拍目の4音を聴く`} data-done={done || undefined} data-current={current || undefined} data-blind={!guide || undefined} data-miss={current && session.wrong || undefined} data-flash={flashCard === card || undefined} onClick={() => {
            const lowBase = session.anchorLow ?? keyPosition.lowMidi;
            const highBase = session.anchorHigh ?? keyPosition.highMidi;
            const steps = cardOffsets.map((offset) => hand === "left" ? [lowBase + offset] : hand === "right" ? [highBase + offset] : [lowBase + offset, highBase + offset]);
            void audio.playSequence(`loop24-card:${card}`, steps, { gapMs: beatMs / 4 });
          }}>
            <div className="lp-card-top"><span className="lp-card-no">{card + 1}</span>{badge ? <span className={`lp-badge lp-badge-${badge.tone}`}>{badge.label}</span> : null}</div>
            <div className="lp-card-name">{cardOffsets.map((offset, index) => {
              const name = loop24NoteName(key, card, offset, (session.anchorLow ?? keyPosition.lowMidi) + offset);
              return <span key={index} data-state={done || (current && index < noteInCard) ? "done" : current && index === noteInCard ? "current" : "todo"}>{name.replace(/-?\d+$/, "")}</span>;
            })}</div>
            <div className="lp-contour" aria-hidden="true">{cardOffsets.map((offset, index) => <i key={index} data-state={done || (current && index < noteInCard) ? "done" : current && index === noteInCard ? "current" : "todo"} style={{ left: `${12 + index * 25.3}%`, top: `${guide ? ((7 - offset) / 9) * 100 : 50}%` }} />)}</div>
            <div className="lp-card-fingers">{fingering ? <>
              {hand !== "left" ? <span data-hand="right"><b>右</b> {LOOP24_RIGHT_FINGERS[card]!.join(" ")}</span> : null}
              {hand !== "right" ? <span data-hand="left"><b>左</b> {LOOP24_LEFT_FINGERS[card]!.join(" ")}</span> : null}
            </> : null}</div>
          </button>;
        })}
      </div>

      <div className={`lp-now${session.wrong ? " lp-now-wrong" : ""}`} data-testid="lp-now">
        <b className="lp-now-key">{loop24LongKeyName(key)}</b>
        {session.mode === "loop" ? <span className="hl-muted">次は {loop24LongKeyName(nextKey)}</span> : null}
        {hand === "both" ? <span className="lp-note">{keyPosition.lowHand === "left" ? "左手が下・右手が上" : "右手が下・左手が上"}</span> : null}
        {session.mode === "loop" && hand === "both" && nextPosition.swapped ? <span className="lp-swap">
          ⇅ 次の調で、{nextPosition.lowHand === "right" ? "左手を右手の1オクターブ上へ" : "右手を左手の1オクターブ上へ"}
        </span> : null}
        <span className="lp-now-space" />
        {wrongText ? <span className="lp-wrong" role="status">{session.wrong ? <b className="hl-feedback-badge" data-status="wrong">もう一度</b> : null}<span>{wrongText}</span></span> : null}
        <span className="lp-streak">{session.mode === "loop" ? (session.loopStreak > 0 ? `${session.loopStreak} 調連続` : "") : `くり返し ${session.repeats + 1} 回目`}</span>
      </div>

      {!props.connected ? <MidiRequiredNotice view={props.midiView} compact description="実技判定と記録には MIDI 接続が必要です。試聴と確認はこのまま使えます。" /> : null}
      {error ? <p role="status" className="hl-muted">{error}</p> : null}

      <div className="lp-keyboard">
        <div className="lp-keyboard-head">
          <span className="hl-muted">{guide ? "薄い色がこの拍の 4 音、白い縁が次に弾く鍵" : "ガイドを消しています。手の位置だけ出します"}</span>
          <span className="lp-keyboard-space" />
          <Button variant="secondary" size="sm" onClick={playModel}>お手本を聴く</Button>
        </div>
        <div className="lp-bracket-lines">
          {hand !== "right" && positionNotes.left.length > 0 ? <span data-hand="left" style={bracketSpan(positionNotes.left, range)}><b>左手</b></span> : null}
          {hand !== "left" && positionNotes.right.length > 0 ? <span data-hand="right" style={bracketSpan(positionNotes.right, range)}><b>右手</b></span> : null}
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
          range={range}
          guideNotes={guideAll}
          leftHandGuideNotes={guideNotes.left}
          rightHandGuideNotes={guideNotes.right}
          nextGuideNotes={nextNotes}
          allowedPitchClasses={[]}
          requiredPitchClasses={[]}
          interactionMode="neutral-monitor"
          level={1}
          matchState="empty"
          {...(fingerLabels === undefined ? {} : { fingerLabels })}
          dojoHeight={keyHeight}
        />
      </div>

      {dialog ? <WarmupCompleteDialog
        kind="loop24"
        title="今日、24 の調を全部まわりました"
        heading="24 調"
        count={768}
        unit="音"
        items={LOOP24_KEYS.map((item) => ({ label: loop24ShortKeyName(item), minor: item.tonality === "minor" }))}
        onClose={() => setDialog(false)}
        onAgain={() => { setDialog(false); restart({ keyIndex: 0, mode: "loop" }); }}
        onNext={() => { setDialog(false); props.onBack(); }}
      /> : null}
    </section>
  );
}
