import { isBackgroundKeyBlocked } from "../../components/ui/backgroundKeys";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import * as Tone from "tone";
import { useStore } from "zustand";
import { ChordCardMark, cardResult } from "../../components/practice/ChordCardResult";
import { BpmScrubField } from "../../components/BpmScrubField";
import { PracticeKeyboard } from "../../components/practice/PracticeKeyboard";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { MidiRequiredNotice } from "../../components/MidiRequiredNotice";
import { GUIDE_HAND_COLORS } from "../../components/music-keyboard/handColors";
import { parseChordLabel } from "../../domain/chords";
import { dojoStore } from "../../domain/chordDojo/runtime";
import { targetSnapshot, snapshotFingerLabels } from "../../domain/chordDojo/targetSnapshot";
import { heldNotes } from "../../domain/liveMidi";
import { master251CanonicalFingerings } from "../../domain/master251/canonicalFingerings";
import { FORMS, KEY_NAMES, withCells, cellKey, type CellKey, type MasterProgress, type MasterRange, type MasterStore } from "../../domain/master251/model";
import {
  Master251LoopSession, lapRecordDecision,
  type LoopGuide, type LoopLap, type LoopUpdate,
} from "../../domain/master251/loopSession";
import {
  MASTER251_ROUTE_IDS, MASTER251_ROUTE_LABELS, masterRouteKeys,
  readMaster251Prefs, writeMaster251Prefs, type Master251Prefs, type Master251RouteId,
} from "../../domain/master251/loopPrefs";
import { DEFAULT_POLICY, quantizeMasterBpm, recordAttempt } from "../../domain/master251/policy";
import {
  MASTER_RANGE_LABELS, masterProgressForRange, selectedMasterRange, targetForMasterRange, withMasterRangeProgress,
} from "../../domain/master251/register";
import { LEARNING_KEYS, isMasterCellLearned, masterPractice, type PracticeChoice } from "../../domain/master251/scheduler";
import { audibleBeat } from "../../domain/progressionVoicingPractice/playAlong";
import { defaultLiveMidiStore } from "../../liveMidi/defaultLiveMidiStore";
import { liveMidiService } from "../../liveMidi/liveMidiService";
import { openMidiPanel } from "../../liveMidi/midiPanel";
import { ProgressionVoicingTransport } from "../../practice/ProgressionVoicingTransport";
import { DojoBackButton } from "./DojoBackButton";
import { HOME_BACK_LABEL } from "./dojoNav";
import { ChevronRight, MasterArt } from "./dojoHomeArt";
import { GrandStaff } from "./GrandStaff";
import { rememberRecent, dojoRecentStore, masterChoiceLabel, type DojoMasterChoice, type DojoMasterChoiceNew } from "./dojoRecent";
import { masterKeyLabel } from "./master251Feedback";
import { MASTER251_RANGE_VIEWPORTS } from "./master251Display";
import { master251ReferenceInput, startMaster251Transport } from "./master251Transport";
import { useDojoMidi } from "./useDojoMidi";
import "./master251.css";
import { tallMarkScale, useStageFit, useTallKeyHeight } from "./tallKeyHeight";

/** P29-01: the home card's direct links open one of the three tabs on a Form. */
export type Master251Open = { readonly tab: "turn" | "grab" | "test"; readonly form: "A" | "B" | "C" | "D" };
/** What the screen can be opened with: a direct link, an old choice or a remembered one. */
export type Master251EntryChoice = Master251Open | PracticeChoice | DojoMasterChoice;

/** The remembered 2-5-1 Master choice as a new-shape choice (an old one opens まわす on its Form). */
function continueChoice(master: DojoMasterChoice | undefined): DojoMasterChoiceNew {
  if (master && "tab" in master) return master;
  return { tab: "turn", form: master?.form ?? "A", range: "original", routeId: "fourth" };
}

const LABEL = { new: "まだ", learning: "練習中", passed: "合格", master: "MASTER" };
const TAB_LABEL = { turn: "まわす", grab: "つかむ", test: "ためす" } as const;
const GUIDE_LABEL: Record<LoopGuide, string> = { keys: "鍵盤あり", chord: "コード名のみ", key: "キー名のみ" };
const DEGREE_LABEL = { ii: "ii（2拍）", V: "V（2拍）", I: "I（4拍）" } as const;
const BEAT_LABELS = ["ii 1", "2", "V 3", "4", "I 着地", "2", "準備 3", "4"] as const;
/** review #27 (30): a lap whose BPM changed mid-way is not recorded. */
const BPM_CHANGED_TEXT = "BPM を変えたので、この周は数えません";
/** One bar of count-in at the start of the shared clock. */
const COUNT_IN_BEATS = 4;
const MAX_AHEAD_BEATS = 0.25;
/** V401-01-fix-1: a miss stays readable for this long after the 30ms tick that judged it. */
const LOOP_NOTICE_MS = 900;

export function Master251Card({ store, onContinue, description, home, masteredRolled }: { store?: MasterStore; onContinue: (choice?: Master251Open) => void; description?: string; home?: boolean; masteredRolled?: boolean }) {
  const progress = masterProgressForRange(withCells(store));
  const cells = progress.cells;
  const mastered = Object.values(cells).filter((cell) => cell.status === "master").length;
  const recent = useStore(dojoRecentStore).entries.find((entry) => entry.kind === "master")?.master;
  const choice = continueChoice(recent);
  const plan = masterPractice(progress), position = plan.learningPositions[plan.form];
  const nextCell = plan.kind === "learning" && position < 12 ? cellKey(plan.form, LEARNING_KEYS[position]!) : undefined;
  return <article className="dojo-card master251-card dojo-home-p20-card" data-testid="home-master">
    {home ? <span className="dojo-home-art-box"><MasterArt store={store} next={nextCell} /></span> : null}
    <div className="dojo-home-card-body">
      <h2><button type="button" className="dojo-card-primary" aria-label="2-5-1 Master 続きから" data-focus-key="master:continue" data-focus-fallback="home:standard:open" onClick={() => onContinue()}>2-5-1 Master</button>{home ? <ChevronRight /> : null}</h2>
      {description ? <p className="dojo-home-p20-desc">{description}</p> : null}
      <div className="dojo-home-p20-stat"><b data-testid="home-master-count" data-rolled={masteredRolled ? "true" : undefined}>{mastered}<small> / 48</small></b></div>
      <button type="button" className="master251-continue" data-testid="master251-continue" onClick={() => onContinue({ tab: choice.tab, form: choice.form })}>続きから: {masterChoiceLabel(choice)}</button>
      <div className="dojo-home-p20-links">
        {(["turn", "grab", "test"] as const).map((tab) => <button key={tab} type="button" className="dojo-home-p20-link" data-focus-key={`master:${tab}`} data-focus-fallback="master:continue" onClick={() => onContinue({ tab, form: choice.form })}>{TAB_LABEL[tab]}</button>)}
      </div>
    </div>
  </article>;
}

/** The route choice: closes on an outside click or Esc, and the trigger takes the focus back. */
function RouteMenu({ value, onChoose, onOpened }: { value: Master251RouteId; onChoose: (route: Master251RouteId) => void; onOpened: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (focus: boolean) => { setOpen(false); if (focus) trigger.current?.focus(); };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (popover.current?.contains(target) || trigger.current?.contains(target)) return;
      close(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); } };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    popover.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey, true); };
  }, [open]);
  return <div className="p29-route">
    <button ref={trigger} type="button" className="p29-chip p29-route-trigger" data-testid="master251-route-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) onOpened(); }}>回し方: <b>{MASTER251_ROUTE_LABELS[value]}</b> <span aria-hidden="true">▾</span></button>
    {open ? <div ref={popover} className="p29-route-popover" role="listbox" aria-label="回し方" data-testid="master251-route-menu">
      {MASTER251_ROUTE_IDS.map((id) => <button key={id} type="button" role="option" aria-selected={id === value} data-testid={`master251-route-${id}`} onClick={() => { setOpen(false); onChoose(id); trigger.current?.focus(); }}>{MASTER251_ROUTE_LABELS[id]}</button>)}
    </div> : null}
  </div>;
}

function commonTones(current: readonly number[], next: readonly number[]): { stay: number; moved: number } {
  const stay = current.filter((note) => next.some((other) => other % 12 === note % 12)).length;
  return { stay, moved: Math.max(current.length, next.length) - stay };
}

export function Master251View({ onExit, initialChoice }: { onExit: () => void; initialChoice?: Master251EntryChoice }) {
  const tallKeys = useTallKeyHeight();
  const runtime = useStore(dojoStore);
  const { sound } = usePreviewSound();
  const initialRoot = useRef<MasterStore>(withCells(runtime.file.master251));
  const initialRange = selectedMasterRange(initialRoot.current);
  /** A v3.3.0 2-5-1 Master session (before this screen) opens on its cell, as a one-key route. */
  const initialSession = initialChoice ? undefined : masterProgressForRange(initialRoot.current, initialRange).session?.cell;
  const [prefs, setPrefsState] = useState<Master251Prefs>(() => {
    const stored = readMaster251Prefs();
    const patch: Partial<Master251Prefs> = { range: initialRange };
    if (initialSession) { patch.form = initialSession[0] as "A" | "B" | "C" | "D"; patch.routeId = "single"; }
    if (initialChoice && "tab" in initialChoice) { patch.tab = initialChoice.tab; patch.form = initialChoice.form; }
    else if (initialChoice?.form) patch.form = initialChoice.form;
    return { ...stored, ...patch };
  });
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const setPrefs = useCallback((patch: Partial<Master251Prefs>) => {
    setPrefsState((current) => {
      const next = { ...current, ...patch };
      writeMaster251Prefs(next);
      prefsRef.current = next;
      return next;
    });
  }, []);

  const rootRef = useRef<MasterStore>(initialRoot.current);
  const [master, setMaster] = useState<MasterProgress>(() => masterProgressForRange(rootRef.current, prefs.range));
  const masterRef = useRef(master);
  masterRef.current = master;

  const saveProgress = useCallback(async (progress: MasterProgress) => {
    masterRef.current = progress;
    setMaster(progress);
    rootRef.current = withMasterRangeProgress(rootRef.current, prefsRef.current.range, progress);
    await dojoStore.getState().save({ ...dojoStore.getState().file, master251: { ...rootRef.current, selectedRange: prefsRef.current.range } });
  }, []);

  const changeRange = useCallback((range: MasterRange) => {
    if (range === prefsRef.current.range) return;
    setPrefs({ range });
    stopTransportRef.current?.();
    const progress = masterProgressForRange(rootRef.current, range);
    masterRef.current = progress;
    setMaster(progress);
    void dojoStore.getState().save({ ...dojoStore.getState().file, master251: { ...rootRef.current, selectedRange: range } });
  }, [setPrefs]);

  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [loop, setLoop] = useState<LoopUpdate>();
  const [lastLap, setLastLap] = useState<LoopLap>();
  /** V401-01-fix-1: the judged miss, kept long enough to read it (the loop only knows it for one 30ms tick). */
  const [loopNotice, setLoopNotice] = useState<{ text: string; until: number }>();
  const lastHitsRef = useRef<[boolean, boolean, boolean]>([false, false, false]);
  const [test, setTest] = useState<{ cell: CellKey; form: "A" | "B" | "C" | "D"; guide: LoopGuide; finished?: LoopLap }>();
  const testRef = useRef(test);
  testRef.current = test;
  const sessionRef = useRef<Master251LoopSession>();
  const transportRef = useRef<ProgressionVoicingTransport>();
  const stopTransportRef = useRef<() => void>();
  const pairRef = useRef<{ beat: number; time: number }>();
  const [error, setError] = useState<string>();
  const [grabbing, setGrabbing] = useState(false);
  const grabTimer = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [handFocus, setHandFocus] = useState<"both" | "lh" | "rh">("both");
  const [grabStaff, setGrabStaff] = useState(true);
  // UI-01: a tall window tries the taller keys and the whole grand staff; when the page would then scroll, it keeps the
  // compact 128px keys and the 150px staff instead (decided before anything is painted).
  // M251-01: what is still left under the keyboard goes to the keys too (up to 40px over the tall height), as in the
  // Harmony Lab. With the staff on the page, the keys start from 128px and take what the staff leaves, so the larger
  // type and the whole staff stay instead of the screen falling back to its compact sizes.
  const staffShown = !test && (prefs.tab === "turn" ? prefs.guide === "keys" && prefs.staffVisible : prefs.tab === "grab" && grabStaff);
  const keyBase = staffShown ? 128 : tallKeys;
  const { roomy, extra: keyExtra } = useStageFit(`${prefs.tab}/${staffShown ? "staff" : "-"}/${prefs.guide}/${prefs.range}/${test ? (test.finished ? "result" : "test") : "-"}`, tallKeys + 40 - keyBase);
  const keyHeight = roomy ? keyBase + keyExtra : 128;
  const [grabKey, setGrabKey] = useState(() => initialSession ? Number(initialSession.slice(2)) : 0);
  const [displayChord, setDisplayChord] = useState(0);
  const rememberKey = useRef(false);

  const { view, connected, audioState, prepareAudio, resetAudio } = useDojoMidi(true, grabbing);

  const stopGrab = useCallback(() => {
    for (const timer of grabTimer.current) clearTimeout(timer);
    grabTimer.current = [];
    transportRef.current?.stop();
    setGrabbing(false);
  }, []);

  const recordLap = useCallback((lap: LoopLap) => {
    const cell = masterRef.current.cells[lap.cell];
    if (!cell) return;
    const decision = lapRecordDecision(lap, cell);
    if (!decision) return;
    const attempt = { at: new Date().toISOString(), ok: decision.ok, recallSec: lap.recallSec, bpm: quantizeMasterBpm(lap.bpm), usedHint: decision.usedHint };
    const next = recordAttempt(cell, attempt, decision.mode, { ...DEFAULT_POLICY, reviewDays: dojoStore.getState().file.settings.reviewDays[0] });
    void saveProgress({ ...masterRef.current, cells: { ...masterRef.current.cells, [lap.cell]: next }, lastSessionAt: attempt.at });
  }, [saveProgress]);

  const stopTransport = useCallback(() => {
    sessionRef.current?.abandon();
    sessionRef.current = undefined;
    pairRef.current = undefined;
    transportRef.current?.stop();
    setPlaying(false);
    setLoop(undefined);
    setLoopNotice(undefined);
    lastHitsRef.current = [false, false, false];
  }, []);
  stopTransportRef.current = stopTransport;

  // P29-01 §1-2: a lost MIDI connection interrupts the lap, so nothing from it reaches the record. A one-key
  // test cannot go on without input either, so it returns to the map instead of waiting forever.
  const connectedRef = useRef(connected);
  useEffect(() => {
    if (connected === connectedRef.current) return;
    connectedRef.current = connected;
    if (connected) return;
    stopTransport();
    if (testRef.current) setTest(undefined);
  }, [connected, stopTransport]);

  const exit = useCallback(async () => {
    stopTransport();
    stopGrab();
    setTest(undefined);
    onExit();
  }, [stopTransport, stopGrab, onExit]);

  const stopTest = useCallback(() => {
    stopTransport();
    setTest(undefined);
  }, [stopTransport]);

  const soundBeat = useCallback(() => {
    const pair = pairRef.current;
    if (!pair) return COUNT_IN_BEATS;
    const context = Tone.getContext();
    const raw = context.rawContext as AudioContext;
    const stamp = typeof raw.getOutputTimestamp === "function" ? raw.getOutputTimestamp() : undefined;
    const nowAudio = stamp?.contextTime ?? context.currentTime;
    const outputLatency = stamp ? raw.outputLatency ?? 0 : 0;
    return audibleBeat({ beat: pair.beat, time: pair.time }, COUNT_IN_BEATS, nowAudio, outputLatency, prefsRef.current.bpm || 80, MAX_AHEAD_BEATS);
  }, []);

  const startLoop = useCallback(async (options: { keys: number[]; form: "A" | "B" | "C" | "D"; range: MasterRange; guide: LoopGuide; bpm: number }) => {
    stopTransport();
    prepareAudio();
    resetAudio();
    setError(undefined);
    setLastLap(undefined);
    const targets = options.keys.map((key) => {
      const target = targetForMasterRange(cellKey(options.form, key), options.range);
      return { cell: cellKey(options.form, key), notes: target.chords.map((entry) => [...entry.notes]) as [number[], number[], number[]] };
    });
    sessionRef.current = new Master251LoopSession({ keys: targets, bpm: options.bpm, guide: options.guide });
    const transport = transportRef.current ?? (transportRef.current = new ProgressionVoicingTransport(true));
    pairRef.current = undefined;
    try {
      await startMaster251Transport({
        transport, form: options.form, keys: options.keys, range: options.range, bpm: options.bpm,
        metronomeEnabled: prefsRef.current.clickOn,
        bassOn: prefsRef.current.bassOn, modelSoundOn: prefsRef.current.modelSoundOn,
        onTransportBeat: (beat, time) => { pairRef.current = { beat, time }; },
      });
      setPlaying(true);
    } catch {
      setError("再生を始められませんでした。もう一度お試しください。");
      transport.stop();
    }
  }, [prepareAudio, resetAudio, stopTransport]);

  const routeKeys = useMemo(() => masterRouteKeys(prefs.routeId, { progress: master, key: grabKey }), [prefs.routeId, master, grabKey]);
  const startTurn = useCallback(() => { void startLoop({ keys: routeKeys, form: prefs.form, range: prefs.range, guide: prefs.guide, bpm: prefs.bpm }); }, [startLoop, routeKeys, prefs.form, prefs.range, prefs.guide, prefs.bpm]);

  const startTest = useCallback((cell: CellKey) => {
    const form = cell[0] as "A" | "B" | "C" | "D";
    const key = Number(cell.slice(2));
    const guide = prefs.guide;
    setTest({ cell, form, guide });
    setDisplayChord(0);
    void startLoop({ keys: [key], form, range: prefs.range, guide, bpm: prefs.bpm });
  }, [prefs.guide, prefs.range, prefs.bpm, startLoop]);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      const session = sessionRef.current;
      if (!session) return;
      const raw = soundBeat();
      if (raw < COUNT_IN_BEATS - 1e-9) return;
      const update = session.update({ beat: raw - COUNT_IN_BEATS, atMs: performance.now(), held: heldNotes(defaultLiveMidiStore.getState().notes) });
      setLoop(update);
      // V401-01-fix-1: the loop judges in 30ms steps, so a miss is held long enough to read; a chord that lands,
      // a finished pass or a stop clears it.
      if (update.error) setLoopNotice({ text: update.error, until: performance.now() + LOOP_NOTICE_MS });
      const gainedHit = update.hits.some((hit, index) => hit && !lastHitsRef.current[index]);
      lastHitsRef.current = [update.hits[0], update.hits[1], update.hits[2]];
      if (gainedHit) setLoopNotice(undefined);
      if (update.lap) {
        setLoopNotice(undefined);
        lastHitsRef.current = [false, false, false];
        setLastLap(update.lap);
        recordLap(update.lap);
        if (testRef.current) {
          transportRef.current?.stop();
          sessionRef.current = undefined;
          pairRef.current = undefined;
          setPlaying(false);
          setTest((current) => current ? { ...current, finished: update.lap } : current);
        }
      }
    }, 30);
    return () => clearInterval(timer);
  }, [playing, soundBeat, recordLap]);

  useEffect(() => () => { transportRef.current?.stop(); transportRef.current = undefined; for (const timer of grabTimer.current) clearTimeout(timer); }, []);

  useEffect(() => {
    return liveMidiService.subscribeBatches((batch) => {
      if (rememberKey.current) return;
      for (const event of batch.events) {
        if ((event.status & 240) === 144 && event.data2 > 0) {
          rememberKey.current = true;
          rememberRecent({ kind: "master", id: "master251", master: { tab: prefsRef.current.tab, form: prefsRef.current.form, range: prefsRef.current.range, routeId: prefsRef.current.routeId } });
          break;
        }
      }
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isBackgroundKeyBlocked(event) || event.repeat) return;
      const target = event.target as HTMLElement | undefined;
      if (target?.closest("input,select,textarea,summary,button,[role=region][tabindex]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (testRef.current) stopTest();
        else if (playingRef.current) stopTransport();
        else if (grabbing) stopGrab();
        else void exit();
        return;
      }
      if (event.code === "Space" && prefsRef.current.tab === "turn" && !testRef.current) {
        event.preventDefault();
        if (playingRef.current) stopTransport(); else startTurn();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const auditionChord = useCallback(async (index: number) => {
    prepareAudio();
    setDisplayChord(index);
    const target = currentTargetRef.current?.chords[index];
    if (!target) return;
    const transport = transportRef.current ?? (transportRef.current = new ProgressionVoicingTransport(true));
    try { await transport.audition([...target.notes], sound); } catch { setError("お手本を再生できませんでした。"); }
  }, [prepareAudio, sound]);

  const auditionProgression = useCallback(async () => {
    prepareAudio();
    stopGrab();
    setGrabbing(true);
    const transport = transportRef.current ?? (transportRef.current = new ProgressionVoicingTransport(true));
    const beats = [2, 2, 4];
    let at = 0;
    for (const [index, chordTarget] of currentTargetRef.current!.chords.entries()) {
      const notes = handFocus === "both" ? [...chordTarget.notes] : handFocus === "lh" ? [...chordTarget.referenceHands.lh] : [...chordTarget.referenceHands.rh];
      const delay = at * 60000 / (prefsRef.current.bpm || 80);
      grabTimer.current.push(setTimeout(() => { void transport.audition(notes, sound).catch(() => undefined); }, delay));
      at += beats[index]!;
    }
    grabTimer.current.push(setTimeout(() => setGrabbing(false), at * 60000 / (prefsRef.current.bpm || 80) + 600));
  }, [prepareAudio, stopGrab, handFocus, sound]);

  const changeBpm = useCallback((bpm: number) => {
    const next = Math.max(40, Math.min(140, Math.round(bpm)));
    setPrefs({ bpm: next });
    sessionRef.current?.setBpm(next);
    transportRef.current?.setBpm(next);
  }, [setPrefs]);

  const applySound = useCallback((next: Master251Prefs) => {
    const transport = transportRef.current;
    if (!transport) return;
    transport.setMetronomeEnabled(next.clickOn);
    const reference = master251ReferenceInput(next.bassOn, next.modelSoundOn);
    transport.setReferenceSoundEnabled(reference.referenceSoundEnabled);
    transport.setReferencePart?.(reference.referencePart);
  }, []);

  const changeGuide = useCallback((next: LoopGuide) => {
    if (testRef.current) {
      setTest((current) => current ? { ...current, guide: next } : current);
      sessionRef.current?.setGuide(next);
      return;
    }
    setPrefs({ guide: next });
    sessionRef.current?.setGuide(next);
  }, [setPrefs]);

  const selectTab = useCallback((tab: Master251Prefs["tab"]) => {
    if (playing) stopTransport();
    stopGrab();
    setTest(undefined);
    setPrefs({ tab });
  }, [playing, stopTransport, stopGrab, setPrefs]);

  const changeRangeAndStop = changeRange;

  const currentCell: CellKey = test ? test.cell : prefs.tab === "grab" ? cellKey(prefs.form, grabKey) : loop ? loop.cell : cellKey(prefs.form, routeKeys[0] ?? 0);
  const currentTarget = useMemo(() => targetForMasterRange(currentCell, prefs.range), [currentCell, prefs.range]);
  const currentTargetRef = useRef(currentTarget);
  currentTargetRef.current = currentTarget;
  const guide: LoopGuide = test ? test.guide : prefs.guide;
  const answerVisible = guide === "keys";
  const chordNamesVisible = guide !== "key";
  const chordIndex = playing && !test ? (loop?.degree === "V" ? 1 : loop?.degree === "I" ? 2 : 0) : displayChord;
  const chord = currentTarget.chords[chordIndex] ?? currentTarget.chords[0]!;
  const fingerPlans = useMemo(() => master251CanonicalFingerings(currentTarget), [currentTarget]);
  const fingerChords = useMemo(() => currentTarget.chords.map((entry) => ({ chord: parseChordLabel(entry.symbol)!, notes: entry.notes, beats: 2, referenceHands: entry.referenceHands })), [currentTarget]);
  const snapshots = useMemo(() => fingerChords.map((entry, index) => targetSnapshot(`master:${currentCell}:${index}`, entry.chord, currentTarget.chords[index]!.notes, fingerPlans[index], KEY_NAMES[currentTarget.key])), [currentCell, currentTarget, fingerChords, fingerPlans]);
  const visibleSnapshot = answerVisible ? snapshots[chordIndex] : undefined;
  const fingerLabels = useMemo(() => snapshotFingerLabels(visibleSnapshot), [visibleSnapshot]);
  const nextKey = routeKeys[(Math.max(0, routeKeys.indexOf(currentTarget.key)) + 1) % routeKeys.length] ?? 0;
  const nextTarget = useMemo(() => targetForMasterRange(cellKey(test?.form ?? prefs.form, nextKey), prefs.range), [test?.form, prefs.form, nextKey, prefs.range]);
  const vl = commonTones(currentTarget.chords[0]!.notes, currentTarget.chords[1]!.notes);
  const finished = test?.finished;
  const masterCount = Object.values(master.cells).filter((cell) => cell.status === "master").length;
  const bpmTier = quantizeMasterBpm(prefs.bpm) === 80 ? "80+ MASTER対象" : `記録:${quantizeMasterBpm(prefs.bpm)}`;
  // V401-01-fix-1: the loop's own error lasts one tick; the held notice keeps a real miss readable.
  const activeLoopError = loop?.error ?? (loopNotice && performance.now() < loopNotice.until ? loopNotice.text : undefined);
  const status = error ? { kind: "error" as const, text: error } : activeLoopError ? { kind: "miss" as const, text: activeLoopError } : lastLap ? { kind: "ok" as const, text: lastLap.bpmChanged ? BPM_CHANGED_TEXT : lastLap.allHit ? "✓ 3つとも揃いました" : lastLap.anyHit ? "✓ 揃ったコードだけ記録しました" : "この周は記録しません" } : { kind: "idle" as const, text: playing ? "伴奏に合わせて、窓の中で和音を揃えてください" : "ループ開始で、ベースとクリックに合わせて回します" };

  const header = <header className="p29-master-head">
    <div className="p29-title-cluster">
      <DojoBackButton label={HOME_BACK_LABEL} onBack={() => void exit()} />
      <h1>2-5-1 Master</h1>
      <span className="p29-count" data-testid="master251-master-count">MASTER {masterCount} / 48</span>
    </div>
    <div className="p29-mode-switch" role="tablist" aria-label="練習のやり方">
      {(["turn", "grab", "test"] as const).map((tab) => <button key={tab} type="button" role="tab" aria-selected={prefs.tab === tab} data-on={prefs.tab === tab || undefined} data-testid={`master251-tab-${tab}`} onClick={() => selectTab(tab)}>{TAB_LABEL[tab]}</button>)}
    </div>
    <div className="p29-head-right">
      <label className="p29-range"><span>音域</span><select aria-label="Masterの音域" value={prefs.range} onChange={(event) => changeRangeAndStop(event.target.value as MasterRange)}><option value="original">原音域</option><option value="octave-down">1オクターブ下</option></select></label>
      <button type="button" className="p29-chip" data-testid="master251-midi" onClick={(event) => { if (playing) stopTransport(); openMidiPanel(event.currentTarget); }}>MIDI 設定</button>
    </div>
  </header>;

  const picker = <section className="p29-picker" aria-label="Formとキー">
    <div className="p29-form-row" role="group" aria-label="Form">
      {FORMS.map((form) => <button key={form} type="button" className="p29-form" aria-pressed={prefs.form === form} data-on={prefs.form === form || undefined} data-testid={`master251-form-${form}`} onClick={() => { if (playing) stopTransport(); setPrefs({ form }); setDisplayChord(0); }}>Form {form}</button>)}
    </div>
    <div className="master251-keys12 p29-keys" role="group" aria-label={`Form ${prefs.form} の12キー`} data-testid="master251-keys12">
      {KEY_NAMES.map((name, key) => {
        const cell = master.cells[cellKey(prefs.form, key)];
        const learned = isMasterCellLearned(cell);
        const current = prefs.tab === "turn"
          ? (loop ? loop.keyIndex === (prefs.routeId === "single" ? 0 : routeKeys.indexOf(key)) && currentTarget.key === key : routeKeys.indexOf(key) === 0 && prefs.tab === "turn" && currentTarget.key === key)
          : currentTarget.key === key;
        return prefs.tab === "turn"
          ? <span key={key} className="master251-key12" data-testid="master251-key12" data-key={key} data-learned={learned || undefined} data-current={current || undefined} aria-label={`${masterKeyLabel(name)} ${current ? "学習中" : learned ? "学習済み" : "まだ"}`}>{masterKeyLabel(name)}</span>
          : <button key={key} type="button" className="master251-key12" data-testid="master251-key12" data-key={key} data-learned={learned || undefined} data-current={current || undefined} aria-pressed={current} aria-label={`${masterKeyLabel(name)} ${current ? "選択中" : learned ? "学習済み" : "まだ"}`} onClick={() => { if (playing) stopTransport(); setGrabKey(key); setDisplayChord(0); }}>{masterKeyLabel(name)}</button>;
      })}
    </div>
  </section>;

  const chordCards = (prefix: string) => <div className="master251-chords p29-chords" data-testid="master251-chords">
    {currentTarget.chords.map((entry, index) => {
      const hit = loop?.hits[index];
      const isCurrent = playing && !test ? loop?.degree === entry.degree && !loop?.inPreparation : index === displayChord;
      return <button key={entry.degree} type="button" className="p29-chord" data-testid={`${prefix}-${index}`} data-current={isCurrent || undefined} data-hit={hit || undefined} aria-label={`${chordNamesVisible ? entry.symbol : "コード名を隠しています"} ${DEGREE_LABEL[entry.degree]}。押すと試聴`} onClick={() => void auditionChord(index)}>
        <span className="p29-chord-head"><i>{DEGREE_LABEL[entry.degree]}</i>{hit ? <ChordCardMark result={cardResult(true, false)} layer="set" bare /> : null}</span>
        <b>{chordNamesVisible ? entry.symbol : "？"}</b>
        <small>{answerVisible ? `${entry.referenceHands.lh.length}左 + ${entry.referenceHands.rh.length}右` : "押すと試聴"}</small>
      </button>;
    })}
  </div>;

  // M251-01: the playing notes stand inside the keyboard's own panel (they are about what the keys judge).
  const help = <p className="p29-help" data-testid="master251-help">共通音は押したままで構いません。ペダルだけで鳴る音は判定に含めません。MASTER は別日の確認を含みます。</p>;
  const keyboard = (prefix: string, forGrab: boolean) => <div className="master251-keyboard p29-keyboard" data-testid={`master251-${prefix}-keyboard`} data-stage-fit-end="true" style={{ "--m251-key-height": `${keyHeight}px` } as CSSProperties}>
    <div className="dojo-keyboard-head"><b>鍵盤</b><span><i className="dojo-held-swatch" />押している音</span>{forGrab ? <><span><i style={{ background: GUIDE_HAND_COLORS.left }} />左手</span><span><i style={{ background: GUIDE_HAND_COLORS.right }} />右手</span></> : <span>指の番号 1 親指 〜 5 小指</span>}</div>
    <PracticeKeyboard dojoHeight={keyHeight} markScale={tallMarkScale(keyHeight)} fingerLabels={forGrab ? snapshotFingerLabels(handFocus === "both" ? visibleSnapshot : undefined) : fingerLabels} appearance="dojo" colorGuideHands hideLegend compactSummary octaveConvention="scientific"
      range={prefs.range === "octave-down" ? { minMidiNote: 24, maxMidiNote: 84 } : { minMidiNote: 36, maxMidiNote: 96 }}
      guideNotes={forGrab ? (handFocus === "both" ? chord.notes : handFocus === "lh" ? chord.referenceHands.lh : chord.referenceHands.rh) : (answerVisible ? chord.notes : [])}
      leftHandGuideNotes={forGrab ? (handFocus !== "rh" ? chord.referenceHands.lh : []) : (answerVisible ? chord.referenceHands.lh : [])}
      rightHandGuideNotes={forGrab ? (handFocus !== "lh" ? chord.referenceHands.rh : []) : (answerVisible ? chord.referenceHands.rh : [])}
      allowedPitchClasses={[]} requiredPitchClasses={[]} interactionMode="neutral-monitor" level={forGrab || answerVisible ? 1 : 2} concealNoteNames={!forGrab && !answerVisible} />
    {help}
  </div>;

  const soundChip = (key: "bassOn" | "clickOn" | "modelSoundOn" | "staffVisible", label: string) => <button key={key} type="button" className="p29-chip" aria-pressed={prefs[key]} data-on={prefs[key] || undefined} data-testid={`master251-${key}`} onClick={() => { const next = { ...prefs, [key]: !prefs[key] }; setPrefs({ [key]: !prefs[key] }); applySound(next); }}>{label} {prefs[key] ? "ON" : "OFF"}</button>;

  const turnStage = <>
    <div className="p29-transport">
      <div className="p29-transport-left">
        <button type="button" className={`p29-play${playing ? " playing" : ""}`} data-testid="master251-play" onClick={() => { if (playing) stopTransport(); else startTurn(); }}>{playing ? "■ 停止 (Space)" : "▶ ループ開始 (Space)"}</button>
        <div className="p29-bpm">
          <BpmScrubField
            idPrefix="master251-bpm"
            inputTestId="master251-bpm"
            label="BPM"
            dragLabel="ドラッグ・ホイールで変える"
            min={40}
            max={140}
            value={prefs.bpm}
            onChange={changeBpm}
          />
          <em data-master={quantizeMasterBpm(prefs.bpm) === 80 || undefined}>{bpmTier}</em>
        </div>
        {([["bassOn", "ベース"], ["clickOn", "クリック"], ["modelSoundOn", "お手本"]] as const).map(([key, label]) => soundChip(key, label))}
        <RouteMenu value={prefs.routeId} onChoose={(routeId) => { if (playing) stopTransport(); setPrefs({ routeId }); }} onOpened={() => sessionRef.current?.markAnswerShown()} />
      </div>
      {/* M251-01: what the screen shows stands apart from what sounds, so the row is one line at 1280. */}
      <div className="p29-transport-right">{soundChip("staffVisible", "五線譜")}</div>
    </div>
    <div className="p29-stage-grid">
      <div className="p29-banner">
        <div className="p29-banner-top">
          <div><b className="p29-key-big">Key {masterKeyLabel(KEY_NAMES[currentTarget.key])}</b><span>Form {prefs.form} · {MASTER_RANGE_LABELS[prefs.range]}</span>{loop ? <span className="p29-lap">{loop.pass + 1}周 · {loop.keyIndex + 1}/{routeKeys.length}</span> : null}</div>
          {/* M251-01: the guide decides what a lap records, so it stands beside that rule. */}
          <div className="p29-banner-meta">
            <div className="p29-guide" role="group" aria-label="ガイド">
              {(["keys", "chord", "key"] as const).map((level) => <button key={level} type="button" aria-pressed={guide === level} data-on={guide === level || undefined} data-testid={`master251-guide-${level}`} onClick={() => changeGuide(level)}>{GUIDE_LABEL[level]}</button>)}
            </div>
            {answerVisible ? <span className="p29-rule" >練習として記録</span> : <span className="p29-rule promo">{bpmTier}</span>}
          </div>
        </div>
        <div className="p29-beat-strip" aria-label="8拍（前半2拍でI着地・後半2拍で次キー準備）" data-testid="master251-beats">
          {BEAT_LABELS.map((label, index) => {
            const group = index < 2 ? "ii" : index < 4 ? "V" : index < 6 ? "I" : "prep";
            const current = loop ? (loop.inPreparation ? index >= 6 : loop.degree === group) : false;
            // The labels repeat ("2" and "4" appear twice), so the beat's own index is part of the key: two equal
            // keys made React keep stray beat boxes when the tab changed and pushed the chord cards out of their grid.
            return <span key={`${index}-${label}`} className="p29-beat" data-group={group} data-current={current || undefined}>{label}</span>;
          })}
        </div>
        {chordCards("master251-chord")}
      </div>
      <aside className="p29-side">
        <div className="p29-next" data-imminent={loop?.inPreparation || undefined}>
          <div className="p29-next-head"><span>NEXT ▶ 次のキー予告</span><span>{loop?.inPreparation ? "準備拍！" : "先読み"}</span></div>
          <div className="p29-next-row"><b>Key {masterKeyLabel(KEY_NAMES[nextTarget.key])}</b><span >{chordNamesVisible ? nextTarget.chords.map((entry) => entry.symbol).join(" → ") : "？ → ？ → ？"}</span></div>
        </div>
        <div className="p29-vl">
          <div className="p29-vl-head"><span>指のつながり</span><span>ii → V</span></div>
          <p><b>{vl.stay}音そのまま</b>・動く指 {vl.moved}音</p>
        </div>
        <div className={`p29-status p29-status-${status.kind}`} data-testid="master251-status" >{status.text}</div>
      </aside>
    </div>
    {answerVisible && prefs.staffVisible ? <div className="p29-staff" data-testid="master251-staff"><div className="p29-staff-meta"><b>{chord.symbol}</b><span>オレンジ: 左手 / 水色: 右手</span></div><GrandStaff compact fingerLayout="aligned" snapshot={visibleSnapshot} viewportSnapshots={MASTER251_RANGE_VIEWPORTS[prefs.range]} /></div> : null}
    {keyboard("turn", false)}
  </>;

  const grabStage = <>
    <div className="p29-transport">
      <div className="p29-transport-left">
        <button type="button" className="p29-play" data-testid="master251-grab-play" onClick={() => void auditionProgression()}>▶ 進行を聴く</button>
        <div className="p29-guide" role="group" aria-label="手の範囲">{([["both", "両手"], ["lh", "左手だけ"], ["rh", "右手だけ"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={handFocus === value} data-on={handFocus === value || undefined} onClick={() => setHandFocus(value)}>{label}</button>)}</div>
        <button type="button" className="p29-chip" aria-pressed={grabStaff} data-on={grabStaff || undefined} data-testid="master251-grab-staff" onClick={() => setGrabStaff(!grabStaff)}>五線譜 {grabStaff ? "ON" : "OFF"}</button>
      </div>
      <span className="p29-note">練習専用（記録を変えずに形を確かめられます）</span>
    </div>
    <div className="p29-stage-grid">
      <div className="p29-banner">
        <div className="p29-banner-top"><div><b className="p29-key-big">Key {masterKeyLabel(KEY_NAMES[currentTarget.key])}</b><span>Form {prefs.form} · {MASTER_RANGE_LABELS[prefs.range]}</span></div><span className="p29-rule">フォームを掴む</span></div>
        {chordCards("master251-grab-chord")}
      </div>
      <aside className="p29-side">
        <div className="p29-vl"><div className="p29-vl-head"><span>指のつながり</span><span>ii → V</span></div><p><b>{vl.stay}音そのまま</b>・動く指 {vl.moved}音</p></div>
        <div className="p29-status p29-status-idle">記録はしません。形と手の移動を確かめます。</div>
      </aside>
    </div>
    {grabStaff ? <div className="p29-staff" data-testid="master251-grab-staff-view"><div className="p29-staff-meta"><b>{chord.symbol}</b><span>Form {prefs.form} · Key {masterKeyLabel(KEY_NAMES[currentTarget.key])}</span></div><GrandStaff compact fingerLayout="aligned" snapshot={snapshots[displayChord] ?? snapshots[0]} viewportSnapshots={MASTER251_RANGE_VIEWPORTS[prefs.range]} /></div> : null}
    {keyboard("grab", true)}
  </>;

  const cellCounts = Object.values(master.cells).reduce((counts, cell) => { counts[cell.status] += 1; if (cell.reviewDue) counts.review += 1; return counts; }, { new: 0, learning: 0, passed: 0, master: 0, review: 0 });
  const matrixStage = <div className="p29-matrix" data-testid="master251-matrix">
    <div className="p29-matrix-head">
      <p className="p29-matrix-note">Form A〜D × 12キー（{MASTER_RANGE_LABELS[prefs.range]}）。マスを押すと、そのキーを1回だけ回します。</p>
      {/* M251-01: the four marks of a cell and how many cells carry each. */}
      <ul className="p29-matrix-legend" data-testid="master251-matrix-legend" aria-label="48マスの内訳">
        {(["master", "passed", "learning", "new"] as const).map((status) => <li key={status} data-status={status}><i aria-hidden="true" />{LABEL[status]}<b>{cellCounts[status]}</b></li>)}
        <li data-review="true"><i aria-hidden="true" />確認<b>{cellCounts.review}</b></li>
      </ul>
    </div>
    {FORMS.map((form) => <div key={form} className="p29-matrix-row"><b>Form {form}</b>{KEY_NAMES.map((name, key) => { const cell = master.cells[cellKey(form, key)]; return <button key={key} type="button" className="p29-cell" data-status={cell.status} data-review={cell.reviewDue || undefined} data-testid={`master251-matrix-${form}:${key}`} aria-label={`Form ${form} ${masterKeyLabel(name)} ${LABEL[cell.status]}${cell.reviewDue ? " 確認" : ""}`} onClick={() => startTest(cellKey(form, key))}><b>{masterKeyLabel(name)}</b><small>{cell.reviewDue ? "確認" : LABEL[cell.status]}</small></button>; })}</div>)}
  </div>;

  const testStage = <>
    <div className="p29-transport p29-test-head">
      <div className="p29-transport-left">
        <b data-testid="master251-test-title">1回テスト · Form {test?.form} · Key {masterKeyLabel(KEY_NAMES[Number(test?.cell.slice(2) ?? 0)])}</b>
        <div className="p29-guide" role="group" aria-label="テストのガイド">{(["keys", "chord", "key"] as const).map((level) => <button key={level} type="button" aria-pressed={guide === level} data-on={guide === level || undefined} onClick={() => changeGuide(level)}>{GUIDE_LABEL[level]}</button>)}</div>
        <span className="p29-note">{MASTER_RANGE_LABELS[prefs.range]} · 1周だけ</span>
      </div>
      <button type="button" className="p29-chip" data-testid="master251-test-cancel" onClick={stopTest}>キャンセル</button>
    </div>
    {finished ? <div className="p29-test-result" data-testid="master251-test-result"><b>{finished.bpmChanged ? BPM_CHANGED_TEXT : finished.allHit ? "✓ 3つとも揃いました" : finished.anyHit ? "✓ 揃ったコードだけ記録しました" : "揃いませんでした（記録しません）"}</b>{finished.bpmChanged ? null : <span>{finished.answerShown ? "答えを見た回として記録" : "ヒントなしの回として記録"}</span>}<button type="button" className="p29-play" onClick={stopTest}>マップに戻る</button></div>
      : <>
        <div className="p29-stage-grid">
          <div className="p29-banner">
            <div className="p29-banner-top"><div><b className="p29-key-big">Key {masterKeyLabel(KEY_NAMES[currentTarget.key])}</b><span>Form {test?.form} · {MASTER_RANGE_LABELS[prefs.range]}</span></div><span className="p29-rule promo">1回テスト</span></div>
            <div className="p29-beat-strip" aria-label="8拍" data-testid="master251-test-beats">{BEAT_LABELS.map((label, index) => { const group = index < 2 ? "ii" : index < 4 ? "V" : index < 6 ? "I" : "prep"; const current = loop ? (loop.inPreparation ? index >= 6 : loop.degree === group) : false; return <span key={`${index}-${label}`} className="p29-beat" data-group={group} data-current={current || undefined}>{label}</span>; })}</div>
            {chordCards("master251-test-chord")}
          </div>
          <aside className="p29-side"><div className={`p29-status p29-status-${status.kind}`}>{playing ? status.text : "準備中…"}</div></aside>
        </div>
        {keyboard("test", false)}
      </>}
  </>;

  return <section className="dojo master251 p29-master" data-testid="master251" data-roomy={roomy || undefined} data-staff={staffShown || undefined} data-tab={prefs.tab} data-phase={test ? "test" : playing ? "playing" : "idle"} data-form={prefs.form} data-range={prefs.range} data-guide={guide} data-cell={currentCell} data-midi-kind={view.kind} data-audio={audioState} data-connected={connected || undefined}>
    {header}
    {/* M251-01: the MIDI notice stands under the head, as on the Harmony Lab's screens (it used to trail the keyboard). */}
    {!connected ? <div className="p29-disconnected">{view.kind === "lost"
      // A lost connection keeps the shared wording: reconnecting continues this practice.
      ? <MidiRequiredNotice compact view={view} as="b" description="MIDI が外れました。つなぎ直すと、この課題から続けます。" />
      : <MidiRequiredNotice compact view={view} as="b" heading="MIDI キーボードをつないでください" description="この練習は MIDI で和音を確かめます。" />}</div> : null}
    {prefs.tab === "test" ? <>{test ? testStage : <>{picker}{matrixStage}</>}</> : <>{picker}{prefs.tab === "turn" ? turnStage : grabStage}</>}
    {/* A face without a keyboard (the map, a finished test) keeps the notes as its last line. */}
    {prefs.tab === "test" && (!test || finished) ? help : null}
  </section>;
}
