import { KeysStudioCover } from "../KeysStudioArt";
import { loop24FingerLabels } from "./loop24FingerLabels";
import { tallMarkScale } from "../tallKeyHeight";
import { useWarmupLayout, WarmupHeader, WarmupProgress, WarmupPhrase, WarmupNext } from "./WarmupLayout";
import { setHarmonyLabFile, useHarmonyLabFile } from "./harmonyLabFileStore";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SegmentedControl } from "../../../components/ui";
import { MidiRequiredNotice } from "../../../components/MidiRequiredNotice";
import { PracticeKeyboard } from "../../../components/practice/PracticeKeyboard";
import { ModelButton, useWarmupModel, warmupPosition } from "./WarmupModel";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import type { HarmonyLabFile } from "../../../domain/harmonyLab/types";
import {
  LOOP24_KEYS, LOOP24_LEFT_FINGERS, LOOP24_POSITIONS, LOOP24_RIGHT_FINGERS, createLoop24Session,
  judgeLoop24NoteOn, localDateKey, loop24GuideNotes, loop24LongKeyName, loop24NoteName, loop24Offsets, loop24ShortKeyName, loop24TodayClearKeys,
  type Loop24Hand, type Loop24Mode, type Loop24Session,
} from "../../../domain/harmonyLab/loop24";
import { loopModel } from "./warmupModelPlayback";
import { WarmupCompleteDialog, WarmupKeyStamp } from "./WarmupCompleteDialog";
import { DojoBackButton } from "../DojoBackButton";
import "./harmonyLab.css";
import "./warmupLayout.css";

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
  const { model, step, stop, toggle } = useWarmupModel("loop24-model");
  const { file, error: readError } = useHarmonyLabFile();
  const [saveError, setError] = useState<string>();
  const error = saveError ?? readError;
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
  const extraRound = useRef<Set<string>>();
  const [dialog, setDialog] = useState(false);
  const [today, setToday] = useState(localDateKey);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const recordedRef = useRef<string>();
  const onRecordedRef = useRef(props.onRecorded);
  onRecordedRef.current = props.onRecorded;
  const heldRef = useRef(new Set<number>());

  useEffect(() => {
    const timer = globalThis.setInterval(() => setToday(localDateKey()), 60_000);
    const visibility = () => { if (document.visibilityState === "visible") setToday(localDateKey()); };
    document.addEventListener("visibilitychange", visibility);
    return () => { globalThis.clearInterval(timer); document.removeEventListener("visibilitychange", visibility); };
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
  const practiceCard = Math.floor(session.stepIndex / 4);
  const { preview, currentCard, noteInCard, progressCard } = warmupPosition(model, step, practiceCard, session.stepIndex % 4);
  const positionNotes = loop24GuideNotes({ ...session, stepIndex: currentCard * 4 });
  const showGuide = guide || (!!model && !preview);
  const guideNotes = showGuide ? positionNotes : { left: [] as number[], right: [] as number[] };

  // Use the same viewport for all eight beats, including the lead-in below the tonic.
  const low = session.anchorMidi ?? session.anchorLow ?? keyPosition.lowMidi;
  const high = session.anchorMidi ?? session.anchorHigh ?? keyPosition.highMidi;
  const minMidiNote = Math.max(0, Math.floor((low - 7) / 12) * 12);
  const range = { minMidiNote, maxMidiNote: Math.min(127, Math.max(minMidiNote + 48, high + 7)) };
  const todayCount = todayKeys.size;

  const restart = useCallback((next: { keyIndex?: number; mode?: Loop24Mode; hand?: Loop24Hand } = {}) => {
    stop();
    setWrongText(undefined);
    setFlashCard(undefined);
    setFlashKey(undefined);
    setSession(() => createLoop24Session({
      keyIndex: next.keyIndex ?? sessionRef.current.keyIndex,
      mode: next.mode ?? sessionRef.current.mode,
      hand: next.hand ?? sessionRef.current.hand,
      sessionId: id(),
    }));
  }, [stop]);

  const recordKey = useCallback((keyIndex: number) => {
    const keyId = `${LOOP24_KEYS[keyIndex]!.keyPc}:${LOOP24_KEYS[keyIndex]!.tonality}`;
    // V5.0.1 review D4-M03: one record per key and session; a restart of the same key is a new session.
    const recorded = `${sessionRef.current.sessionId}:${keyId}`;
    if (recordedRef.current === recorded) return;
    recordedRef.current = recorded;
    const before = loop24TodayClearKeys(records, today);
    const extra = extraRound.current;
    if (extra) {
      const wasIncomplete = extra.size < LOOP24_KEYS.length;
      extra.add(keyId);
      if (wasIncomplete && extra.size === LOOP24_KEYS.length) setDialog(true);
    } else if (before.size === 23 && !before.has(keyId)) setDialog(true);
    runtimeHarmonyLabRepository().recordLoop24KeyCompletion({ keyId, sessionId: sessionRef.current.sessionId })
      .then((loaded) => {
        setHarmonyLabFile(loaded);
        onRecordedRef.current?.(loaded);
        setToday(localDateKey());
        if (!extra && !extraRound.current && loop24TodayClearKeys(loaded.loop24Keys).size === 24 && before.size === 23) setDialog(true);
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
        stop();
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
  }, [recordKey, stop]);

  const inputsDone = session.stepIndex;
  const noteNames = (card: number) => loop24Offsets(key)[card]!.map(offset =>
    loop24NoteName(key, card, offset, (session.anchorLow ?? keyPosition.lowMidi) + offset).replace(/-?\d+$/, ""));
  const nextBeat = currentCard < 7;
  const guideAll = showGuide ? [...new Set([...guideNotes.left, ...guideNotes.right])] : [];
  const nextNotes = [guideNotes.left[noteInCard], guideNotes.right[noteInCard]].filter((note): note is number => note !== undefined);
  const fingerLabels = useMemo(() => {
    if (!fingering || !showGuide) return undefined;
    return loop24FingerLabels(hand, positionNotes, LOOP24_LEFT_FINGERS[currentCard]!, LOOP24_RIGHT_FINGERS[currentCard]!);
  }, [currentCard, fingering, showGuide, positionNotes, hand]);

  const { stage, keyHeight } = useWarmupLayout(!!file, props.connected);
  if (!file) return <section className="dojo hl">
    <DojoBackButton label="Chord Dojo" onBack={props.onBack} />
    {error && <p role="status" className="hl-error">{error}</p>}
  </section>;
  return (
    <section ref={stage} className="dojo hl wu lp-warmup" data-preview={preview || undefined} data-testid="loop24-view" data-key-index={session.keyIndex} data-mode={session.mode}>
      <WarmupHeader kind="lp" onBack={props.onBack}
        heading={<>
          <span className="lp-title-bar" aria-hidden="true" />
          <h1><KeysStudioCover family="lab" /> 24調ループ</h1>
          <span className="lp-modenote">{session.mode === "learn" ? "覚える · この調をくり返します（記録なし）" : "まわす · 止まらずに次の調へ"}</span>
        </>}
        restart={() => restart()}>
        <SegmentedControl size="compact" label="モード" options={modeOptions} value={mode} onChange={(value) => { setMode(value); restart({ mode: value }); }} />
        <SegmentedControl size="compact" label="手" options={handOptions} value={hand} onChange={(value) => { setHand(value); restart({ hand: value }); }} />
        <button type="button" className="hl-toggle lp-toggle" data-testid="lp-guide" aria-pressed={guide} onClick={() => setGuide((on) => !on)}>ガイド {guide ? "ON" : "OFF"}</button>
        <button type="button" className="hl-toggle lp-toggle" data-testid="lp-fingering" disabled={!guide} aria-pressed={guide && fingering} onClick={() => setFingering((on) => !on)}>運指 {guide && fingering ? "ON" : "OFF"}</button>
      </WarmupHeader>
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
          >{loop24ShortKeyName(item)}{flashKey === index && session.mode === "loop" ? <WarmupKeyStamp /> : null}</button>;
        })}
      </div>
      {!props.connected ? <MidiRequiredNotice view={props.midiView} compact description="実技判定と記録には MIDI 接続が必要です。試聴と確認はこのまま使えます。" /> : null}
      {error ? <p role="status" className="hl-muted">{error}</p> : null}
      <WarmupProgress kind="lp" title={loop24LongKeyName(key)} done={inputsDone} total={32} today={todayCount} playing={!!model}>
        {session.mode === "loop" ? <span>次の調は {loop24LongKeyName(nextKey)}</span>
          : <span className="wu-learn-note">この調をくり返します（記録なし）</span>}
      </WarmupProgress>

      <div key={`${session.keyIndex}/${hand}`} className="lp-cards">
        {Array.from({ length: 8 }, (_, card) => {
          const cardOffsets = loop24Offsets(key)[card]!;
          const badge = cardBadge(session.keyIndex, card);
          const done = card < progressCard;
          const current = card === currentCard;
          const practice = preview && card === practiceCard;
          const position = current ? noteInCard : practice ? session.stepIndex % 4 : -1;
          const state = (index: number) => current && index === position ? "current"
            : (done && !current) || index < position ? "done" : "todo";
          return <button type="button" key={card} className="lp-card" aria-label={`${card + 1}拍目の4音を聴く`}
            aria-pressed={preview && current} aria-current={practice ? "step" : undefined}
            data-done={done || undefined} data-current={current || undefined} data-blind={!showGuide || undefined}
            data-miss={!model && current && session.wrong || undefined} data-flash={!model && flashCard === card || undefined}
            onClick={() => toggle(loopModel(session, card))}>
            <div className="lp-card-top"><span className="lp-card-no">{String(card + 1).padStart(2, "0")}</span>{badge ? <span className={`lp-badge lp-badge-${badge.tone}`}>{badge.label}</span> : null}</div>
            <div className="lp-contour" aria-hidden="true">
              {showGuide && <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <polyline points={cardOffsets.map((offset, index) => [12.5 + index * 25, 78 - offset * 9].join(",")).join(" ")} vectorEffect="non-scaling-stroke" />
              </svg>}
              {cardOffsets.map((offset, index) => <i key={index} data-state={state(index)} style={{ left: (12.5 + index * 25) + "%", top: (showGuide ? 78 - offset * 9 : 50) + "%" }} />)}
            </div>
            <div className="lp-card-name">{noteNames(card).map((name, index) =>
              <span key={index} data-state={state(index)}>{name}</span>)}</div>
          </button>;
        })}
      </div>

      <div className={`lp-now${!model && session.wrong ? " lp-now-wrong" : ""}`} data-testid="lp-now">
        <div className="wu-current">
          <strong>{currentCard + 1}<small> 拍目</small></strong>
          <span>{loop24LongKeyName(key)} {noteInCard >= 0 && `${noteInCard + 1} 音目 / 4 音`}</span>
        </div>
        <WarmupPhrase notes={noteNames(currentCard)} hand={hand} visible={showGuide} active={noteInCard}
          fingering={fingering} left={LOOP24_LEFT_FINGERS[currentCard]!} right={LOOP24_RIGHT_FINGERS[currentCard]!} />
        {preview ? <WarmupNext label="練習位置" value={`${practiceCard + 1} 拍目`} />
          : showGuide && <WarmupNext label={nextBeat ? "次の拍" : session.mode === "loop" ? "次の調" : "くり返し"}
          value={nextBeat ? noteNames(currentCard + 1).join(" ") : loop24ShortKeyName(session.mode === "loop" ? nextKey : key)} />}
        <div className="wu-feedback">
          {hand === "both" ? <span className="lp-note">{keyPosition.lowHand === "left" ? "左手が下・右手が上" : "右手が下・左手が上"}</span> : null}
          {session.mode === "loop" && hand === "both" && nextPosition.swapped ? <span className="lp-swap">
            ⇅ 次の調で、{nextPosition.lowHand === "right" ? "左手を右手の1オクターブ上へ" : "右手を左手の1オクターブ上へ"}
          </span> : null}
          <span className="lp-now-space" />
          {!model && wrongText ? <span className="lp-wrong" role="status">{session.wrong ? <b className="hl-feedback-badge" data-status="wrong">もう一度</b> : null}<span>{wrongText}</span></span> : null}
          <span className="lp-streak">{session.mode === "loop" ? (session.loopStreak > 0 ? `${session.loopStreak} 調連続` : "") : `くり返し ${session.repeats + 1} 回目`}</span>
        </div>
      </div>

      <div className="lp-keyboard" data-model={model ? true : undefined} data-stage-fit-end="true">
        <div className="lp-keyboard-head">
          <span className="hl-muted">{preview && !guide ? "白い縁が鳴っている鍵" : model ? "薄い色がこの拍の 4 音、白い縁が鳴っている鍵" : guide ? "薄い色がこの拍の 4 音、白い縁が次に弾く鍵" : "ガイドを消しています。手の位置だけ出します"}</span>
          {hand === "both" && <span className="hl-muted"><span className="lp-swap-key">⇅</span> 黄線の調で左右入れ替え</span>}
          <span className="lp-keyboard-space" />
          <ModelButton playing={!!model} onClick={() => toggle(loopModel(session))} />
        </div>
        <div className="lp-bracket-lines">
          {hand !== "right" && positionNotes.left.length > 0 ? <span data-hand="left" style={bracketSpan(positionNotes.left, range)}><b>左手</b></span> : null}
          {hand !== "left" && positionNotes.right.length > 0 ? <span data-hand="right" style={bracketSpan(positionNotes.right, range)}><b>右手</b></span> : null}
        </div>
        <div data-key-bed>
          <PracticeKeyboard
            appearance="dojo" studioGuideFill
            hideLegend
            compactSummary
            octaveConvention="scientific"
            colorGuideHands
            fingerBadges
            guideTint
            showGuideDots={false}
            fillHeight
            range={range}
            guideNotes={guideAll}
            leftHandGuideNotes={guideNotes.left}
            rightHandGuideNotes={guideNotes.right}
            nextGuideNotes={model ? step?.pitches ?? [] : nextNotes}
            allowedPitchClasses={[]}
            requiredPitchClasses={[]}
            interactionMode="neutral-monitor"
            level={1}
            matchState="empty"
            {...(fingerLabels === undefined ? {} : { fingerLabels })}
            dojoHeight={keyHeight}
            {...(keyHeight > 150 ? { markScale: tallMarkScale(keyHeight * 128 / 150) } : {})}
          />
        </div>
      </div>

      {dialog ? <WarmupCompleteDialog
        kind="loop24"
        count={LOOP24_KEYS.reduce((total, item) => total + loop24Offsets(item).reduce((subtotal, beat) => subtotal + beat.length, 0), 0)}
        unit="音"
        summary={`${loop24Offsets(key).length} 拍 × ${loop24Offsets(key)[0]!.length} 音 × ${LOOP24_KEYS.length} 調`}
        entries={LOOP24_KEYS.map((item) => ({ label: loop24ShortKeyName(item), minor: item.tonality === "minor" }))}
        onClose={() => setDialog(false)}
        onAgain={() => { extraRound.current = new Set(); setDialog(false); restart({ keyIndex: 0, mode: "loop" }); }}
        onNext={() => { setDialog(false); props.onBack(); }}
      /> : null}
    </section>
  );
}
