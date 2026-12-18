import { PracticeBpmField } from "../../../components/GlobalBpmField";
import { BassScore } from "./BassScore";
import { BarMap, type BarRange } from "./BarMap";
import { Repeat, SlidersHorizontal } from "lucide-react";
import { isBackgroundKeyBlocked } from "../../../components/ui/backgroundKeys";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Tone from "tone";
import { Button, Chip, IconButton, Popover, SegmentedControl, Select } from "../../../components/ui";
import { useMetronome } from "../../../components/MetronomeProvider";
import { STANDARD_BASS_TUNINGS } from "../domain/constants";
import { EchoPracticeFrame, useEchoActive } from "../ui/EchoPracticeFrame";
import {
  StageButton,
  StageCount,
  StageFrame,
  StageFretboard,
  StageLane,
  StageMeter,
  StageResultHead,
  StageTools,
  recommendFretPositions,
  type LaneNote,
  type PlacedFretDot,
  type ResultFact,
  type StageStep,
} from "../stage/Stage";
import { takeNotes, useJudgedTake, type JudgedTakePhase } from "../stage/useJudgedTake";
import { MidiBassPlayback } from "./playback";
import { MIDI_BASS_FEEDBACK_QUALIFIED } from "./qualification";
import type { BassAnalysis } from "./analysis";
import { midiBassWindow, type MidiBassSong, type MidiBassSettings } from "./model";
import { noteName } from "./noteName";
import type { DegreeUiSettings } from "../ui/BassPracticeView";
import { AlbumCover } from "../ui/BassPracticeHome";
import { TruncText } from "../../../components/ui/TruncText";

export interface MidiBassPracticeProps {
  active?: boolean;
  onRecording?: (busy:boolean)=>void;
  song: MidiBassSong;
  settings: MidiBassSettings;
  instrument: DegreeUiSettings;
  onBack: () => void;
  onSongChange: (song: MidiBassSong) => Promise<void>;
  onSettingsChange: (settings: MidiBassSettings) => Promise<void>;
}

const RUNNING_PHASES = new Set<JudgedTakePhase>(["preparing", "counting", "recording", "analyzing"]);
const RECORDING_STOPPED_NOTICE = "途中で止めたため、判定・記録は行っていません。";
const ATTEMPT_SAVE_ERROR = "記録を保存できませんでした。";
const TOLERANCE_LABELS: Record<MidiBassSettings["timingToleranceMs"], string> = {
  50: "きびしい ±50ms",
  70: "ふつう ±70ms",
  100: "ゆるい ±100ms",
  150: "おおらか ±150ms",
};

function textWidthPx(text: string): number {
  return [...text].reduce((sum, ch) => sum + (/[\u0020-\u007e♭♯✓✗＋]/.test(ch) ? 8 : 12.5), 0);
}

function fitLaneNote(note: LaneNote, lengthBeats: number, minBeatPx: number): LaneNote {
  // StageLane sets padding-inline:5px (10px) + 4px margin in P23-64 CSS; keep text within box bounds so heavy jitter never overflows.
  const beatPx = Math.max(minBeatPx, 860 / Math.max(1, lengthBeats));
  const innerPx = note.durationBeats * beatPx - 14;
  if (!note.text) return note;
  const sub = note.sub && textWidthPx(note.text) + 4 + textWidthPx(note.sub) <= innerPx ? note.sub : undefined;
  if (textWidthPx(note.text) <= innerPx) return sub === note.sub ? note : { ...note, sub };
  const compact = note.kind === "ok" ? "✓" : note.kind === "pitch" ? "✗" : undefined;
  const text = compact && textWidthPx(compact) <= innerPx ? compact : undefined;
  return { ...note, text, sub: undefined };
}

type Mode = "learn" | "sync" | "through";
const speeds = {learn:60,sync:85,through:100} as const;
const levels = (mode:Mode) => [mode==="through" ? 0 : mode==="sync" ? 44 : 100,74,66,100];
function scaled<T extends {velocity:number}>(notes:readonly T[],level:number) {
  return level ? notes.map(n=>({...n,velocity:n.velocity*level/100})) : [];
}

export function MidiBassPractice({ active:visible=true, onRecording, song, settings, instrument, onBack, onSongChange, onSettingsChange }: MidiBassPracticeProps) {
  const [startBar, setStartBar] = useState(song.attempts[0]?.window.startBar ?? 1);
  const lastLength = song.attempts[0]?.window.bars;
  const [bars, setBars] = useState(lastLength===1 || lastLength===2 || lastLength===4 || lastLength===8 ? lastLength : settings.defaultWindowBars);
  const [tempo, setTempo] = useState<number>(song.attempts[0]?.tempoPercent ?? settings.defaultTempoPercent);
  const [mode,setMode] = useState<Mode>(tempo===60?"learn":tempo===100?"through":"sync");
  const [mix,setMix] = useState(()=>levels(mode));
  const [staff,setStaff] = useState(false);
  const [loop,setLoop] = useState<BarRange | undefined>(()=>lastLength && lastLength!==bars
    ? {first:startBar,last:startBar+lastLength-1} : undefined);
  const [seek,setSeek] = useState(0);
  const listenTicket = useRef(0);
  const [showFret, setShowFret] = useState(true);
  const accompaniment = mix[2] > 0;
  const [listening, setListening] = useState(false);
  const [listenBeat, setListenBeat] = useState<number>();
  const [notice, setNotice] = useState<string>();

  const playback = useMemo(() => new MidiBassPlayback(), []);
  const { enabled: click, setEnabled: setClick } = useMetronome();
  const window = useMemo(() => midiBassWindow(song, startBar, loop ? loop.last-loop.first+1 : bars, tempo), [song, startBar, bars, tempo, loop]);
  const resetKey = `${song.id}:${window.startBar}:${window.bars}:${tempo}`;
  const totalBars = Math.ceil(song.lengthBeats / 4);

  const chordLabels = useMemo(
    () => song.chordLabels?.filter((c) => c.startBeat >= window.startBeat && c.startBeat < window.startBeat + window.lengthBeats)
      .map((c) => ({ startBeat: c.startBeat - window.startBeat, label: c.label })) ?? [],
    [song.chordLabels, window.startBeat, window.lengthBeats],
  );
  const accompanimentNotes = useMemo(
    () => scaled(window.accompaniment.flatMap(t=>t.notes),mix[2]),
    [mix, window.accompaniment],
  );
  const sessionIdRef = useRef(0);
  const practiceSessionId = useMemo(() => `midi-bassline-${song.id}-${++sessionIdRef.current}`, [song.id]);

  const stopListen = useCallback(() => {
    ++listenTicket.current;
    playback.stop();
    setListening(false);
    setListenBeat(undefined);
  }, [playback]);

  useEffect(() => () => { ++listenTicket.current; playback.stop(); }, [playback]);

  const backing = useMemo(()=>({
    drums: scaled(window.drums,mix[1]), guide: scaled(window.bass,mix[0]), clickLevel:mix[3]/100,
  }),[window,mix]);

  const take = useJudgedTake({
    mode: "midi-bassline",
    resetKey,
    practiceSessionId,
    target: window.bass,
    bpm: window.bpm,
    lengthBeats: window.lengthBeats,
    beatsPerBar: 4,
    pitchRule: settings.octaveCountsAsCorrect ? "octave" : "exact",
    judge: {
      timingToleranceMs: settings.timingToleranceMs,
      autoLatencyCorrection: settings.autoLatencyCorrection,
    },
    accompaniment: accompanimentNotes,
    backing,
    click: click && mix[3]>0,
  });

  const takeRunning = RUNNING_PHASES.has(take.phase);
  const locked = takeRunning;
  useEffect(()=>{onRecording?.(locked);return ()=>onRecording?.(false);},[locked,onRecording]);
  useEffect(()=>{if (!visible) { stopListen(); take.stopPlayback(); if (takeRunning) take.stop(); }},[visible]);

  // Record cancellation notice when a running take is stopped before completion or failure.
  const prevPhaseRef = useRef<JudgedTakePhase>(take.phase);
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = take.phase;
    if (RUNNING_PHASES.has(prev) && take.phase === "idle" && !take.result) {
      setNotice(RECORDING_STOPPED_NOTICE);
    }
  }, [take.phase, take.result]);

  // Persist each judged take into song.attempts at most once.
  const songRef = useRef(song);
  songRef.current = song;
  const onSongChangeRef = useRef(onSongChange);
  onSongChangeRef.current = onSongChange;
  const savedResultRef = useRef<BassAnalysis>();
  useEffect(() => {
    if (take.phase !== "done" || !take.result || savedResultRef.current === take.result) return;
    savedResultRef.current = take.result;
    if (!MIDI_BASS_FEEDBACK_QUALIFIED) {
      setNotice("音の判定は資格確認が未完了のため表示しません。録音を聴き比べできます。");
      return;
    }
    const measured = take.result;
    const attempt = {
      completedAt: new Date().toISOString(),
      window: { startBar: window.startBar, bars: window.bars },
      tempoPercent: tempo,
      toleranceMs: settings.timingToleranceMs,
      counts: measured.counts,
      meanOffsetMs: measured.meanOffsetMs,
      latencyCorrectionMs: measured.latencyCorrectionMs,
      marks: measured.marks.map((m) => m.kind),
    };
    void onSongChangeRef.current({
      ...songRef.current,
      lastPracticedAt: attempt.completedAt,
      attempts: [attempt, ...songRef.current.attempts].slice(0, 200),
    }).catch(() => setNotice(ATTEMPT_SAVE_ERROR));
  }, [take.phase, take.result, window.startBar, window.bars, tempo, settings.timingToleranceMs]);

  const stopAll = useCallback(() => {
    stopListen();
    take.stopPlayback();
    if (takeRunning) take.stop();
    else take.reset();
  }, [stopListen, take, takeRunning]);

  const changeWindow = useCallback((nextStart: number, nextBars = bars, nextTempo = tempo, nextLoop?: BarRange) => {
    if (locked) return;
    stopListen();
    take.reset();
    setNotice(undefined);
    setSeek(0);
    setLoop(nextLoop);
    setStartBar(nextStart);
    setBars(nextBars);
    setTempo(nextTempo);
    const preset = nextTempo===60 || nextTempo===80 || nextTempo===85 || nextTempo===100 ? nextTempo : settings.defaultTempoPercent;
    if (nextBars===settings.defaultWindowBars && preset===settings.defaultTempoPercent) return;
    void onSettingsChange({ ...settings, defaultWindowBars: nextBars, defaultTempoPercent: preset })
      .catch(() => setNotice("設定を保存できませんでした。"));
  }, [bars, locked, onSettingsChange, settings, stopListen, take, tempo]);

  const nextWindowStart = window.startBar + window.bars <= totalBars ? window.startBar + window.bars : 1;
  const nextWindow = useCallback(() => {
    changeWindow(nextWindowStart);
  }, [changeWindow, nextWindowStart]);

  const audition = useMemo(() => listening ? midiBassWindow(song, startBar,
    loop ? loop.last - loop.first + 1 : "all", tempo) : window, [listening, song, startBar, loop, tempo, window]);
  const listen = useCallback(async () => {
    if (locked) return;
    if (listening) { stopListen(); return; }
    take.stopPlayback();
    setNotice(undefined);
    const id = ++listenTicket.current;
    const part = midiBassWindow(song,startBar,loop ? loop.last-loop.first+1 : "all",tempo);
    const skip = loop ? 0 : seek;
    const trim = (notes:typeof part.bass) => !skip ? notes : notes.flatMap(n=>{
      const end = n.startBeat+n.durationBeats;
      if (end <= skip) return [];
      return [{...n,startBeat:Math.max(0,n.startBeat-skip),durationBeats:end-Math.max(skip,n.startBeat)}];
    });
    setListenBeat(skip);
    setListening(true);
    try {
      const ok = await playback.prepare();
      if (id !== listenTicket.current) return;
      if (!ok) throw new Error("お手本を再生できませんでした。");
      playback.start(trim(part.bass),trim(scaled(part.accompaniment.flatMap(t=>t.notes),mix[2])),
        part.bpm,part.lengthBeats-skip,click && mix[3]>0,b=>setListenBeat(b+skip),
        () => { setListening(false); setListenBeat(undefined); setSeek(0); },0,4,
        { drums:trim(scaled(part.drums,mix[1])),repeat:!!loop,clickLevel:mix[3]/100 });
    } catch (caught) {
      if (id !== listenTicket.current) return;
      stopListen();
      setNotice(caught instanceof Error ? caught.message : "お手本を再生できませんでした。");
    }
  }, [listening, locked, playback, stopListen, take, song, startBar, loop, tempo, click, mix, seek]);

  const recordDisabledReason = window.bass.length === 0
    ? "この区間にはベースの音がありません。別の区間を選んでください。"
    : window.durationMs > 59800
      ? "録音は60秒までです。区間を短くするかテンポを上げてください。"
      : undefined;

  const record = useCallback(() => {
    if (locked || recordDisabledReason) return;
    stopListen();
    setNotice(undefined);
    savedResultRef.current = undefined;
    void Tone.start().catch(() => undefined);
    take.start();
  }, [locked, recordDisabledReason, stopListen, take]);

  const step: StageStep = takeRunning || take.phase === "failed" ? 1 : take.phase === "done" && take.result ? 2 : 0;
  const result = step === 2 ? take.result : undefined;
  const attemptSaveFailed = step === 2 && notice === ATTEMPT_SAVE_ERROR;
  const normalResult = Boolean(result && !attemptSaveFailed);
  const practiceState = takeRunning
    ? (take.phase === "recording" ? "recording" : take.phase === "counting" ? "counting" : take.phase === "analyzing" ? "analyzing" : "preparing")
    : take.phase === "failed" ? "failed"
      : step === 2 ? "result"
        : listening ? "listening" : "ready";

  const active = useEchoActive() && visible;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!active || event.repeat || isBackgroundKeyBlocked(event) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && (event.target.closest("input, select, textarea, [contenteditable='true']") || event.key !== "Escape" && event.target.closest("button, a, [role='dialog']"))) return;
      const key = event.key.toLowerCase();
      let handled = true;
      if (key === "escape") {
        if (takeRunning) take.stop();
        else { take.stopPlayback(); stopListen(); }
      } else if (key === " " && takeRunning) {
        take.stop();
      } else if (takeRunning) {
        handled = false;
      } else if (key === " ") {
        if (step === 0) {
          if (listening) stopListen();
          else record();
        }
        else if (step === 2) take.playTarget();
        else handled = false;
      } else if (key === "r" && (step === 0 || step === 2 || take.phase === "failed") && !recordDisabledReason) {
        record();
      } else if (key === "l" && step===0) {
        void listen();
      } else if (key === "arrowleft") {
        changeWindow(Math.max(1,startBar-window.bars));
      } else if (key === "n" || key === "arrowright") {
        nextWindow();
      } else {
        handled = false;
      }
      if (handled) event.preventDefault();
    };
    globalThis.window.addEventListener("keydown", handler);
    return () => globalThis.window.removeEventListener("keydown", handler);
  }, [active, changeWindow, startBar, window.bars, listening, listen, nextWindow, record, recordDisabledReason, step, stopListen, take, takeRunning]);

  // Auto-scroll the lane cleanly across wide multi-bar windows.
  const laneHostRef = useRef<HTMLDivElement>(null);
  const minBeatPx = showFret ? 64 : 48;
  const activeBeat = take.phase === "recording" ? take.beat : step === 2 && take.playing ? take.beat : listening ? listenBeat : undefined;
  useEffect(() => {
    if (activeBeat === undefined) return;
    const viewport = laneHostRef.current?.querySelector<HTMLElement>(".bp-lane-scroll");
    if (!viewport) return;
    const x = 76 + activeBeat * minBeatPx;
    if (x > viewport.scrollLeft + viewport.clientWidth - 100 || x < viewport.scrollLeft) {
      viewport.scrollLeft = Math.max(0, x - viewport.clientWidth * 0.3);
    }
  }, [activeBeat, minBeatPx]);

  // Both views use this section's exact target pitches, not a new hand position for the playing note.
  const { stringCount, fretRange } = instrument;
  const { min: fretMin, max: fretMax } = fretRange;
  const guidePositions = useMemo(() => recommendFretPositions(window.bass.map((note) => note.pitch),
    STANDARD_BASS_TUNINGS[stringCount], { min: fretMin, max: fretMax }), [fretMin, fretMax, stringCount, window.bass]);

  const refNotes: LaneNote[] = useMemo(() => window.bass.map((n, index) => {
    const pitchName = noteName(n.pitch);
    const pos = guidePositions[index];
    const fretText = pos ? `${stringCount - pos.stringIndex}弦 ${pos.fret}` : undefined;
    const note: LaneNote = {
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
      kind: "ref",
      text: pitchName,
      sub: showFret ? fretText : undefined,
      label: fretText ? `${pitchName} ${fretText}` : pitchName,
    };
    if (normalResult) return showFret && pos
      ? { ...note, sub: `${fretText}F`, compactPosition: `${stringCount - pos.stringIndex}–${pos.fret}` }
      : note;
    return fitLaneNote(note, window.lengthBeats, minBeatPx);
  }), [guidePositions, minBeatPx, normalResult, showFret, stringCount, window.bass, window.lengthBeats]);

  // Keep measured pitch/timing intact. The judged lane fits the actual cell, not an assumed view width.
  const takeLaneNotes: LaneNote[] = useMemo(() => result
    ? takeNotes(result, window.bpm, window.lengthBeats, window.bass)
    : [], [result, window.bass, window.bpm, window.lengthBeats]);

  const windowAttempts = useMemo(
    () => song.attempts.filter((a) => a.window.startBar === window.startBar && a.window.bars === window.bars),
    [song.attempts, window.bars, window.startBar],
  );

  const currentNoteIndex = activeBeat !== undefined
    ? window.bass.findIndex((n) => activeBeat >= n.startBeat && activeBeat < n.startBeat + n.durationBeats)
    : -1;

  const fretboard = (marks?: BassAnalysis["marks"]) => {
    const dotAt = (index: number): readonly PlacedFretDot[] => {
      const position = guidePositions[index];
      if (!position) return [];
      const { pitch } = window.bass[index];
      const mark = marks?.[index];
      return [{
        position,
        midiNote: pitch,
        label: noteName(pitch),
        ...(mark && mark.kind !== "ok" ? { tone: "warn" as const } : {}),
      }];
    };
    return (
      <StageFretboard
        placedDots={currentNoteIndex >= 0 ? dotAt(currentNoteIndex) : window.bass.flatMap((_, index) => dotAt(index))}
        stringCount={stringCount}
        fretRange={fretRange}
        handedness={instrument.handedness}
      />
    );
  };

  const tools = (
    <StageTools>
      <Popover
        label="判定の決まり"
        className="bass-midi-judge-popover"
        trigger={(props) => (
          <Chip {...props} data-testid="midi-judge-conditions">
            {`判定 ${TOLERANCE_LABELS[settings.timingToleranceMs]}`}
          </Chip>
        )}
      >
        <div className="bp-tools-panel" style={{ maxHeight: "min(70vh, 520px)", overflowY: "auto" }}>
          <label>タイミングの許し
            <Select
              aria-label="タイミングの許し"
              className="w-full"
              value={settings.timingToleranceMs}
              disabled={locked}
              onChange={(e) => void onSettingsChange({ ...settings, timingToleranceMs: Number(e.target.value) as MidiBassSettings["timingToleranceMs"] }).catch(() => setNotice("設定を保存できませんでした。"))}
            >
              <option value={50}>きびしい ±50ms</option>
              <option value={70}>ふつう ±70ms</option>
              <option value={100}>ゆるい ±100ms</option>
              <option value={150}>おおらか ±150ms</option>
            </Select>
          </label>
          <label style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={settings.octaveCountsAsCorrect}
              disabled={locked}
              onChange={(e) => void onSettingsChange({ ...settings, octaveCountsAsCorrect: e.target.checked }).catch(() => setNotice("設定を保存できませんでした。"))}
            />
            <span>オクターブ違いを合いにする</span>
          </label>
          <label style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={settings.autoLatencyCorrection}
              disabled={locked}
              onChange={(e) => void onSettingsChange({ ...settings, autoLatencyCorrection: e.target.checked }).catch(() => setNotice("設定を保存できませんでした。"))}
            />
            <span>音のずれの補正 自動</span>
          </label>
          {windowAttempts.length > 0 ? (
            <section className="grid gap-1 border-t border-[var(--lv-border)] pt-2">
              <h4 className="m-0 text-xs font-semibold text-[var(--lv-text)]">この区間の記録</h4>
              {windowAttempts.slice(0, 5).map((a, i) => (
                <p className="m-0" key={`${a.completedAt}-${i}`}>
                  {new Date(a.completedAt).toLocaleString("ja-JP")} · {a.counts.correct}/{a.counts.total} 合いました
                </p>
              ))}
            </section>
          ) : null}
          <p>単音の演奏を対象にした目安です。録音は「残す」を押した時だけ保存します。</p>
        </div>
      </Popover>
    </StageTools>
  );

  const changeLoop = (range?:BarRange) => changeWindow(range?.first ?? startBar,bars,tempo,range);
  const songBar = (
    <div className="bs-head">
      <Button size="sm" disabled={locked} onClick={() => { stopAll(); onBack(); }}>‹ 曲一覧</Button>
      <AlbumCover id={song.id} />
      <div className="bs-title">
        <TruncText as="h2" text={song.title} title={song.title} />
        <small>{Math.round(song.bpm)} BPM{"\u3000·\u30004/4\u3000·\u3000"}{totalBars} 小節</small>
      </div>
      <SegmentedControl label="練習方法" value={mode}
        options={([{value:"learn",label:"つかむ"}, {value:"sync",label:"合わせる"}, {value:"through",label:"通して弾く"}] as const)
          .map(o=>({...o,disabled:locked}))}
        onChange={value=>{
          setMode(value); setMix(levels(value));
          changeWindow(startBar,bars,speeds[value],loop);
        }}/>
      <Chip aria-label="お気に入り" selected={song.favorite} disabled={locked}
        onClick={()=>void onSongChange({...song,favorite:!song.favorite}).catch(()=>setNotice("保存できませんでした。"))}>
        {song.favorite ? "★" : "☆"}
      </Chip>
      <Chip aria-pressed={staff} selected={staff} onClick={()=>setStaff(v=>!v)}>五線譜</Chip>
      <Chip aria-label="弦とフレットを出す" aria-pressed={showFret} selected={showFret} onClick={()=>setShowFret(v=>!v)}>指板</Chip>
      <Popover label="ミキサー" trigger={props=><Chip {...props} disabled={locked}><SlidersHorizontal size={14}/> ミキサー</Chip>}>
        <div className="bp-tools-panel bs-mixer">
          {["お手本ベース","ドラム","伴奏","クリック"].map((label,i)=><label key={label}>
            {label}<output>{mix[i]}%</output>
            <input type="range" min={0} max={100} value={mix[i]} aria-label={label}
              disabled={listening || (i===1 && !song.drums?.length) || (i===2 && !song.accompaniment.length)}
              onChange={e=>setMix(mix.map((v,j)=>i===j?Number(e.target.value):v))}/>
          </label>)}
          <label><input type="checkbox" checked={click} disabled={listening} onChange={()=>setClick(!click)}/> クリックを鳴らす</label>
          <p>試聴ではベースが原音量に戻ります。</p>
          <Button size="sm" disabled={listening} onClick={()=>setMix(levels(mode))}>この段階の初期値に戻す</Button>
        </div>
      </Popover>
    </div>
  );
  const endBar = window.startBar + window.bars - 1;
  const shown = listening || takeRunning ? startBar + 2*Math.floor((activeBeat ?? 0)/8) : startBar;
  const overview = (
    <div className="bs-strip">
      <IconButton label="前の区間" size="sm" disabled={locked || startBar===1} onClick={()=>changeWindow(Math.max(1,startBar-window.bars))}>‹</IconButton>
      <BarMap song={song} from={shown} last={listening || takeRunning ? shown+1 : endBar} loop={loop}
        disabled={locked} onSelect={bar=>changeWindow(bar)} onLoop={changeLoop}/>
      <IconButton label="次の区間" size="sm" disabled={locked || endBar>=totalBars} onClick={nextWindow}>›</IconButton>
    </div>
  );
  const score = <BassScore part={audition} instrument={instrument} board={showFret} staff={staff}
    beat={activeBeat ?? (takeRunning ? 0 : seek)}
    onSeek={locked || listening ? undefined : setSeek}
    chords={listening ? song.chordLabels?.map(c=>({...c,startBeat:c.startBeat-audition.startBeat})) ?? [] : chordLabels} />;
  const stageBody = (() => {
    if (step === 1) {
      const recordingNow = take.phase === "recording";
      return (
        <StageFrame step={1} keys={takeRunning ? "Esc 止める" : "R もう一度 · N 次の区間"} state={practiceState}>
          {tools}
          {take.phase === "counting" ? <StageCount beats={4} current={take.count} /> : null}
          <p className="bp-say">
            {take.phase === "analyzing" ? "判定しています…"
              : take.phase === "failed" ? "うまく録れませんでした"
                : take.phase === "counting" || take.phase === "preparing" ? "カウントのあとに弾き始めます"
                  : "伴奏に合わせて弾いてください"}
          </p>
          {score}
          {take.phase === "failed" ? <p className="bp-note-line" role="alert">{take.error}</p> : null}
          {recordingNow ? (
            <p className="bp-note-line" data-testid="midi-input-line">
              <StageMeter level={take.inputLevel} />
              {take.inputLevel > 0.004 ? "入力に音が届いています" : "入力に音が来ていません。機器とチャンネルを確かめてください"}
              {" · クリック "}{click ? "入" : "切"}
              {song.accompaniment.length > 0 ? ` · 伴奏 ${accompaniment ? "入" : "切"}` : ""}
              {" · 録音は判定にだけ使い、保存しません"}
            </p>
          ) : null}
          <div className="bp-actions">
            {takeRunning ? (
              <StageButton tone="record" keyHint="Esc" onClick={take.stop} data-testid="midi-stop">■ 止める</StageButton>
            ) : (
              <>
                <StageButton onClick={() => { setNotice(undefined); take.reset(); }} data-testid="midi-back-listen">1 聴くに戻る</StageButton>
                <StageButton tone="primary" keyHint="R" disabled={Boolean(recordDisabledReason)} onClick={record} data-testid="midi-retry">● もう一度</StageButton>
              </>
            )}
          </div>
          {notice ? <p className="bp-note-line" role="alert">{notice}</p> : null}
        </StageFrame>
      );
    }

    if (step === 2 && result) {
      const qualified = MIDI_BASS_FEEDBACK_QUALIFIED;
      const good = qualified && result.counts.total > 0 && result.counts.correct / result.counts.total >= 0.75;
      // V430-FIX2 §6: the same mark as the four echo practices — perfect when every note matched with nothing
      // extra; good at three quarters or more but not perfect; nothing when the take was not judged.
      const perfect = qualified && result.counts.total > 0
        && result.counts.correct === result.counts.total && result.counts.extra === 0;
      const verdict = !qualified ? undefined : perfect ? "perfect" : good ? "good" : undefined;
      const drift = Math.abs(result.meanOffsetMs) <= 15 ? "ちょうど" : result.meanOffsetMs > 0 ? "少し遅め" : "少し早め";
      const facts: ResultFact[] = qualified ? [
        { text: `合った ${result.counts.correct}`, tone: "ok" },
        { text: `音が違う ${result.counts.wrongPitch}`, tone: "ng" },
        { text: `早い・遅い ${result.counts.timing}`, tone: "warn" },
        ...(result.counts.missed > 0 ? [{ text: `抜け ${result.counts.missed}`, tone: "mute" as const }] : []),
        ...(result.counts.extra > 0 ? [{ text: `余分な音 ${result.counts.extra}`, tone: "ng" as const }] : []),
        { text: `タイミング 平均 ${result.meanOffsetMs >= 0 ? "+" : ""}${Math.round(result.meanOffsetMs)}ms（${drift}）` },
        { text: settings.autoLatencyCorrection ? `ずれの補正 自動 ${Math.round(result.latencyCorrectionMs)}ms` : "ずれの補正 切" },
      ] : [];
      const kept = take.recorderStatus === "saved";
      const recentTwo = windowAttempts.slice(0, 2)
        .map((a) => `${new Date(a.completedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} ${a.counts.correct}/${a.counts.total}`)
        .join(" · ");
      const history = recentTwo ? <p className="bp-note-line" data-testid="midi-window-attempts">この区間の記録：{recentTwo}</p> : undefined;
      return (
        <StageFrame step={2} keys="Space お手本 · R もう一度 · N 次の区間"
          footerDetail={normalResult ? history : undefined} tone={!attemptSaveFailed ? verdict : undefined} state={practiceState}>
          {tools}
          <div className="bass-midi-result-head" data-testid="midi-bass-result">
            {attemptSaveFailed ? (
              <p className="bp-note-line bass-midi-attempt-save-alert" role="alert" data-testid="midi-attempt-save-alert">
                <strong>{ATTEMPT_SAVE_ERROR}</strong><span>この周の判定は確認できます。録音の試聴や録り直しもできます。</span>
              </p>
            ) : null}
            {qualified ? (
              <StageResultHead big={`${result.counts.correct} / ${result.counts.total}`} label="音が合いました" facts={facts} verdict={attemptSaveFailed ? undefined : verdict} />
            ) : (
              <StageResultHead big="完了" label="録音を取りました" facts={facts} />
            )}
          </div>
          <div ref={laneHostRef} className="w-full flex justify-center">
            <StageLane
              lengthBeats={window.lengthBeats}
              beatsPerBar={4}
              wide
              minBeatPx={minBeatPx}
              fitJudgmentLabels
              rows={[
                { label: "お手本", notes: refNotes, fitReference: normalResult, positionLegend: normalResult && showFret ? "弦–フレット" : undefined },
                { label: "自分", notes: takeLaneNotes },
              ]}
              {...(chordLabels.length > 0 ? { chords: chordLabels } : {})}
              {...(take.beat !== undefined && take.playing ? { playhead: take.beat } : {})}
            />
          </div>
          {showFret ? fretboard(result.marks) : null}
          <div className="bp-actions" data-testid="midi-result-actions">
            <StageButton onClick={take.playTarget} aria-pressed={take.playing === "target"}>▶ お手本</StageButton>
            <StageButton onClick={take.playTake} aria-pressed={take.playing === "take"}>▶ 自分</StageButton>
            <StageButton onClick={take.playOverlay} aria-pressed={take.playing === "overlay"}>▶ 重ねて</StageButton>
            <StageButton onClick={take.keep} disabled={kept} data-testid="midi-keep-take">{kept ? "残しました" : "録音を残す"}</StageButton>
            <span className="bp-actions-gap" aria-hidden="true" />
            <StageButton keyHint="R" disabled={Boolean(recordDisabledReason)} onClick={record} data-testid="midi-record-again">● もう一度</StageButton>
            <StageButton tone="primary" keyHint="N" onClick={nextWindow} data-testid="midi-next-window">次の区間</StageButton>
          </div>
          {!normalResult ? history : null}
          {notice && !attemptSaveFailed ? <p className="bp-note-line" role="alert">{notice}</p> : null}
        </StageFrame>
      );
    }

    return (
      <div className="bs-practice">
        {tools}
        {score}
        <div className="bs-actions">
          <PracticeBpmField bpm={Math.round(window.bpm)} min={Math.min(30,Math.round(song.bpm*.6))} max={Math.max(240,Math.round(song.bpm))}
            disabled={locked} testId="bass-tempo" onChange={bpm=>changeWindow(startBar,bars,100*bpm/song.bpm,loop)} />
          <small>{Math.round(tempo)}%</small>
          <Chip aria-label="ループ" aria-pressed={!!loop} selected={!!loop}
            title="小節の帯を右クリック、または右ドラッグで範囲を選択"
            onClick={()=>changeLoop(loop ? undefined : {first:startBar,last:endBar})}>
            <Repeat size={16}/>{loop && (loop.first+"–"+loop.last)}
          </Chip>
          <Popover label="練習する区間" trigger={props=><Chip {...props}>
            <span data-testid="midi-bass-window-summary">{startBar}〜{endBar} 小節</span>
          </Chip>}>
            <div className="bp-tools-panel">
              <label>開始小節<Select aria-label="開始小節" value={startBar} onChange={e=>changeWindow(Number(e.target.value))}>
                {Array.from({length:totalBars},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
              </Select></label>
              <SegmentedControl label="区間の長さ" value={String(bars)}
                options={[1,2,4,8,"all"].map(b=>({value:String(b),label:b==="all"?"全部":b+"小節"}))}
                onChange={value=>changeWindow(startBar,value==="all"?"all":Number(value) as 1|2|4|8)} />
              <p>帯を右ドラッグしてループ。範囲内の右クリックで解除。</p>
            </div>
          </Popover>
          <div style={{flex:1}}/>
          <StageButton keyHint="L" data-testid="midi-listen" onClick={()=>void listen()}>{listening?"止める":"お手本を聴く"}</StageButton>
          <StageButton tone="primary" keyHint="Space" disabled={!!recordDisabledReason} onClick={record} data-testid="midi-record">練習開始</StageButton>
        </div>
        {recordDisabledReason && <p className="bp-note-line" role="status">{recordDisabledReason}</p>}
        {notice && <p className="bp-note-line" role="alert">{notice}</p>}
      </div>
    );
  })();

  return (
    <EchoPracticeFrame rail={false}>
      <div className="bass-midi-shell" data-testid="midi-bass-practice" data-practice-state={practiceState}
        data-stage-step={step} data-record-blocked={Boolean(recordDisabledReason) || undefined} data-attempt-save-failed={attemptSaveFailed || undefined}
        data-recording-stopped={notice === RECORDING_STOPPED_NOTICE || undefined} data-normal-result={normalResult || undefined}>
        {/* Never remount the audio input between ready, count-in, recording and review. */}
        {take.recorder}
        {songBar}
        {overview}
        {stageBody}
      </div>
    </EchoPracticeFrame>
  );
}
