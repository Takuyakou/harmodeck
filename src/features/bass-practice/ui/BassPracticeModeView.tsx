import { DropSleeve, useDropTask } from "../../../components/sleeves/DropSleeve";
import { useMidiDrop } from "../../../components/sleeves/useMidiDrop";
import { readBoundedMidiPath } from "../../../storage/boundedMidiReader";
import { inspectMidiBass, type MidiBassImport } from "../midi/import";
import { X } from "lucide-react";
import { IconButton } from "../../../components/ui";
import { Chip, Popover, Select } from "../../../components/ui/controls";
import { SegmentedControl } from "../../../components/ui/controls";
import { useClaimMidiMonitor } from "../../../audio/midiMonitorClaims";
import { MidiBassLibraryView } from "../midi/LibraryView";
import "./bassPractice.css";
import "./bassPracticeHome.css";
import { EchoPracticeFrame } from "./EchoPracticeFrame";
import { StageFretboard, StageIdentification, StageToolsSlot } from "../stage/Stage";
import { useRecordChannel } from "../recording/application/recordChannelStore";
import { RetainedTakesPanel } from "../recording/ui/RetainedTakesPanel";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import {
  isBassPracticeBasslineEchoEnabled,
  isBassPracticeChordContextEnabled,
  isBassPracticeDegreeEchoEnabled,
  isBassPracticeRhythmEchoEnabled,
  isBassPracticeRootMotionEnabled,
  isBassPracticeMidiBasslineEnabled,
} from "../application/featureFlag";
import type { ChordContextHistoryEntry, RootMotionHistoryEntry, RootMotionNoteCount, RhythmPracticeAttempt, SourceBasslineHistoryEntry, SourceBasslineWindowBars, VaultChordContextSnapshot } from "../domain";
import type { VaultPickerCandidateView, VaultSourceBasslineCandidateView } from "../application/vaultPickerCandidates";
import { BassPracticeView, type DegreeUiSettings } from "./BassPracticeView";
import { BassKeyboardHelp } from "./BassKeyboardHelp";
import { BassPracticeHome, BassSleeve, BASS_HOME_MODE_NAMES, type BassHomeMode } from "./BassPracticeHome";
import { bassHomeData } from "../application/bassHomeData";
import { useMidiBassActivity } from "../midi/useActivity";
import type { PracticeFileV2 } from "../infra/repository/practiceRepository";
import { useMemo } from "react";
import { BasslinePracticeView, type BasslinePracticeViewProps } from "./BasslinePracticeView";
import { RhythmPracticeView } from "./RhythmPracticeView";
import { RootMotionPracticeView } from "./RootMotionPracticeView";
import { useScreenMenu } from "../../../components/AppShell";

/** P22-03 §1: the same names the Home's 「続きから」 uses to open one practice. */
export type BassPracticeMode = "degree" | "rhythm" | "bassline" | "root-motion" | "midi";
type Mode = BassPracticeMode;
type BassPracticeModeViewProps = ComponentProps<typeof BassPracticeView> & {
  /** Opened from the Home's 「続きから」: the tab to show first (ignored when that practice is switched off). */
  readonly initialMode?: Mode;
  readonly blockMidiDrop?: boolean;
  readonly onRhythmAttemptCompleted?: (attempt: RhythmPracticeAttempt) => Promise<void>;
  readonly chordContextSnapshot?: VaultChordContextSnapshot;
  readonly resolveSavedChordNotes?: BasslinePracticeViewProps["resolveSavedChordNotes"];
  readonly chordContextSnapshots?: readonly VaultChordContextSnapshot[];
  /** Live-title candidates are picker-only and never cross into Practice persistence. */
  readonly vaultPickerCandidates?: readonly VaultPickerCandidateView[];
  readonly vaultSourceBasslines?: readonly VaultSourceBasslineCandidateView[];
  readonly onChordContextHistoryRecorded?: (entry: ChordContextHistoryEntry) => Promise<void>;
  readonly sourceBasslineHistory?: readonly SourceBasslineHistoryEntry[];
  readonly onSourceBasslineHistoryRecorded?: (entry: SourceBasslineHistoryEntry) => Promise<void>;
  readonly onSourceBasslineWindowBarsChange?: (bars: SourceBasslineWindowBars) => Promise<void>;
  readonly onRootMotionHistoryRecorded?: (entry: RootMotionHistoryEntry) => Promise<void>;
  readonly onRootMotionNoteCountChange?: (noteCount: RootMotionNoteCount) => Promise<void>;
  /** P23-25 P5: the practice file, so the home can read 7 days / last time from the records that exist. */
  readonly practiceFile?: PracticeFileV2 | undefined;
  /** P23-28 F8-1: grows each time the left menu opens Bass Practice without naming a practice — show the picker again. */
  readonly homeRequest?: number;
};

/** P23-62: the practices drawn on the shared stage (no right column, no badge, the input chip in the band). */
const STAGE_MODES: ReadonlySet<Mode> = new Set<Mode>(["degree", "rhythm", "root-motion", "bassline", "midi"]);

const CHANNEL_LABELS = { auto: "自動", left: "左 / 入力1", right: "右 / 入力2", "mono-sum": "モノラル合成" } as const;

/** P23-62: 「入力 自動」 — which input channel the take records, and the takes kept with 「録音を残す」. */
function InputChip() {
  const [channel, setChannel] = useRecordChannel();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); trigger.current?.querySelector("button")?.focus(); };
  return (
    <span ref={trigger}><Popover label="録音の入力" className="bass-input-popover" open={open} onOpenChange={setOpen}
      trigger={(props) => <Chip {...props} data-testid="bass-input-chip">入力 {CHANNEL_LABELS[channel]}</Chip>}>
      <div className="bass-input-menu">
        <header className="bass-input-menu-head">
          <h2>録音の入力</h2>
          <IconButton size="sm" label="録音の入力を閉じる" onClick={close}><X size={15} /></IconButton>
        </header>
        <section className="bass-input-settings" aria-label="入力設定">
        <label>入力チャンネル
          <Select aria-label="入力チャンネル" value={channel} onChange={(event) => setChannel(event.target.value as keyof typeof CHANNEL_LABELS)}>
            {(Object.keys(CHANNEL_LABELS) as (keyof typeof CHANNEL_LABELS)[]).map((value) => <option key={value} value={value}>{CHANNEL_LABELS[value]}</option>)}
          </Select>
        </label>
        <p>オーディオインターフェースにつなぎ、伴奏やクリックはヘッドホンで聴いてください。録音は判定にだけ使い、「録音を残す」を押した時だけ保存します。</p>
        </section>
        <RetainedTakesPanel showWhenEmpty />
      </div>
    </Popover></span>
  );
}


/** P23-28 F1: the top band's one line — the name, the badge and the practice's own sentence. */
const MODE_INFO: Record<Mode, { readonly badge: string; readonly description: string }> = {
  degree: { badge: "自己評価 · 自動採点ではありません", description: "短いフレーズを聴き、歌い、度数で捉えてからベースで再現します。" },
  rhythm: { badge: "自己評価 · 自動採点ではありません", description: "リズムを聴き、思い出し、歌ってからベースで再現します。" },
  "root-motion": { badge: "自己評価 · 自動採点ではありません", description: "ルート間の動きを見分け、歌ってベースで再現します。" },
  bassline: { badge: "自己評価 · 自動採点ではありません", description: "コード進行を聴き、ベースラインを思い出して演奏します。" },
  midi: { badge: "弾き終わってから自動で判定（目安）", description: "MIDIのお手本を聴いて、ベースで弾いた録音を1音ずつ確かめます。" },
};

/**
 * Keep enabled mode views mounted while switching tabs.  Degree Echo owns a
 * live Practice session, so unmounting it merely to reveal another mode would
 * incorrectly mark that session abandoned.
 */
export function BassPracticeModeView({ blockMidiDrop, onRhythmAttemptCompleted, chordContextSnapshot, resolveSavedChordNotes, chordContextSnapshots, vaultPickerCandidates, vaultSourceBasslines, onChordContextHistoryRecorded, sourceBasslineHistory, onSourceBasslineHistoryRecorded, onSourceBasslineWindowBarsChange, onRootMotionHistoryRecorded, onRootMotionNoteCountChange, practiceFile, homeRequest, initialMode, ...degreeProps }: BassPracticeModeViewProps) {
  // V430-FIX3 §2: Bass practice plays its own bass, harmony and click; the app-wide keyboard piano would layer
  // over that, and this screen never reads the MIDI keyboard, so it holds the keyboard sound for its whole life.
  useClaimMidiMonitor();
  const [instrument, setInstrument] = useState<DegreeUiSettings>(() => ({ stringCount: degreeProps.initialSettings?.stringCount ?? 4, handedness: degreeProps.initialSettings?.handedness ?? "right", fretRange: degreeProps.initialSettings?.fretRange ?? { min: 0, max: 12 }, singEnabled: degreeProps.initialSettings?.singEnabled ?? true, singingReferenceMode: degreeProps.initialSettings?.singingReferenceMode ?? "auto" }));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useRef<HTMLSpanElement>(null);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  const [settingsError, setSettingsError] = useState<string>();
  const sharedSettings = { ...degreeProps.initialSettings, ...instrument, version: 1 as const, sessionTargetCount: degreeProps.initialSettings?.sessionTargetCount ?? 8 };
  const changeSettings = async (next: DegreeUiSettings) => {
    try { await degreeProps.onSettingsChange?.(next); setInstrument(next); setSettingsError(undefined); }
    catch { setSettingsError("設定を保存できませんでした。元の設定を保持しています。"); }
  };
  // P23-25 P1/P2: the home comes first; the practices keep running (hidden) behind it.
  const midiAttempts = useMidiBassActivity();
  const [resumeSong,setResumeSong] = useState<string>();
  const latestMidi = useMemo(()=>midiAttempts.reduce<typeof midiAttempts[number] | undefined>(
    (last,take)=>!last || take.completedAt>last.completedAt ? take : last, undefined),[midiAttempts]);
  const homeData = useMemo(() => bassHomeData({ file: practiceFile, midiAttempts }), [practiceFile, midiAttempts]);
  const midiEnabled = isBassPracticeMidiBasslineEnabled();
  const degreeEnabled = isBassPracticeDegreeEchoEnabled();
  const rhythmEnabled = isBassPracticeRhythmEchoEnabled();
  const basslineEnabled = isBassPracticeBasslineEchoEnabled();
  const chordContextEnabled = isBassPracticeChordContextEnabled();
  const rootMotionEnabled = isBassPracticeRootMotionEnabled();
  const firstEnabledMode: Mode = degreeEnabled ? "degree" : rhythmEnabled ? "rhythm" : basslineEnabled ? "bassline" : rootMotionEnabled ? "root-motion" : "midi";
  const enabledChordContextSnapshot = chordContextEnabled ? chordContextSnapshot : undefined;
  const isEnabled = (candidate: Mode | undefined): candidate is Mode => candidate !== undefined
    && (candidate === "degree" ? degreeEnabled
      : candidate === "rhythm" ? rhythmEnabled
        : candidate === "bassline" ? basslineEnabled
          : candidate === "root-motion" ? rootMotionEnabled
            : midiEnabled);
  const [mode, setMode] = useState<Mode>(() => (isEnabled(initialMode) ? initialMode : enabledChordContextSnapshot && basslineEnabled ? "bassline" : firstEnabledMode));
  useEffect(() => { if (enabledChordContextSnapshot && basslineEnabled) setMode("bassline"); }, [basslineEnabled, enabledChordContextSnapshot?.signature]);
  const enabledModes: BassHomeMode[] = [
    ...(degreeEnabled ? (["degree"] as const) : []),
    ...(rhythmEnabled ? (["rhythm"] as const) : []),
    ...(rootMotionEnabled ? (["root-motion"] as const) : []),
    ...(basslineEnabled ? (["bassline"] as const) : []),
    ...(midiEnabled ? (["midi"] as const) : []),
  ];
  // A practice asked for by name (the Home's 続きから, a saved progression, a chord-context handoff) skips the home.
  const [dropped, setDropped] = useState<{ name: string; input: MidiBassImport }>();
  const [dropError, setDropError] = useState("");
  const [dropLocked, setDropLocked] = useState(false);
  const { pack, task } = useDropTask();
  const [showHome, setShowHome] = useState(() => !isEnabled(initialMode) && !(enabledChordContextSnapshot && basslineEnabled));
  const accepting = !blockMidiDrop && midiEnabled && (showHome || mode === "midi") && !dropLocked && !settingsOpen && !dropped;
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, [mode, showHome, accepting]);
  const over = useMidiDrop(accepting && !task.busy, files => pack((async () => {
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const id = ++generation.current;
    setDropError("");
    const file = files[0];
    const name = typeof file === "string" ? file.split(/[\\/]/).pop() ?? "" : file?.name;
    if (files.length !== 1 || !/\.midi?$/i.test(name)) {
      setDropError("MIDI ファイルを1曲ずつ選んでください。");
      return;
    }
    try {
      if (typeof file !== "string" && file.size > 2097152) throw new RangeError();
      const bytes = typeof file === "string" ? await readBoundedMidiPath(file) : new Uint8Array(await file.arrayBuffer());
      if (id !== generation.current) return;
      if (bytes.length > 2097152) throw new RangeError();
      const input = inspectMidiBass(bytes);
      setDropped({ name, input });
      setMode("midi");
      setShowHome(false);
    } catch (e) {
      if (id === generation.current) setDropError(e instanceof RangeError ? "MIDI は2MBまで読み込めます。" : "MIDI を読み込めませんでした。4/4 拍子のファイルを確認してください。");
    }
  })()));
  // V433 U23: the header's name goes back to the home only from a practice.
  useScreenMenu(showHome);
  useEffect(() => { if (isEnabled(initialMode)) setShowHome(false); }, [initialMode, degreeEnabled, rhythmEnabled, basslineEnabled, rootMotionEnabled, midiEnabled]);
  // P23-28 F8-1: the left menu's Bass Practice is pressed again while a practice is open — come back to the picking screen.
  const homeRequestRef = useRef(homeRequest);
  useEffect(() => {
    if (homeRequest === homeRequestRef.current) return;
    homeRequestRef.current = homeRequest;
    setShowHome(true);
  }, [homeRequest]);
  const instrumentSettings = <fieldset className="bass-instrument-options"><legend>楽器 <small>すべての練習で共通</small></legend>
        <div className="bass-instrument-preview" data-testid="bass-instrument-preview">
          <StageFretboard {...instrument} dots={[{ midiNote: 38, label: "D" }, { midiNote: 43, label: "G" }, { midiNote: 45, label: "A" }]} />
        </div>
        <div className="bass-instrument-option">弦数<SegmentedControl
          label="共通の弦数"
          value={String(instrument.stringCount)}
          options={[{ value: "4", label: "4 弦" }, { value: "5", label: "5 弦" }]}
          onChange={(value) => void changeSettings({ ...instrument, stringCount: Number(value) === 5 ? 5 : 4 })}
        /></div>
        <div className="bass-instrument-option">利き手<SegmentedControl<"right" | "left">
          label="共通の利き手"
          value={instrument.handedness}
          options={[{ value: "right", label: "右利き" }, { value: "left", label: "左利き" }]}
          onChange={(handedness) => void changeSettings({ ...instrument, handedness })}
        /></div>
        <div className="bass-instrument-option">フレット<SegmentedControl
          label="共通のフレット範囲"
          value={`${instrument.fretRange.min}-${instrument.fretRange.max}`}
          options={[{ value: "0-7", label: "0〜7" }, { value: "0-12", label: "0〜12" }, { value: "5-17", label: "5〜17" }]}
          onChange={(value) => {
            const [min, max] = value.split("-").map(Number);
            void changeSettings({ ...instrument, fretRange: { min: min ?? 0, max: max ?? 12 } });
          }}
        /></div>
        <button type="button" onClick={() => { setSettingsOpen(false); settingsTrigger.current?.querySelector("button")?.focus(); }}>閉じる</button>
      </fieldset>;
  if (!degreeEnabled && !rhythmEnabled && !basslineEnabled && !rootMotionEnabled && !midiEnabled) return null;

  return (
    <div className="bass-practice-shell">
      <DropSleeve over={over} task={task} scene="bass" />
      {dropError && <div role="alert" className="bass-settings-error">{dropError} <button onClick={()=>setDropError("")}>閉じる</button></div>}
      {/* P23-25 P1: the practices stay mounted (a hidden Degree Echo keeps its session); the home is shown over them. */}
      <div className="bass-stage bass-home-stage" hidden={!showHome}>
        <BassPracticeHome
          modes={enabledModes}
          info={homeData.info}
          midiResume={latestMidi && {title:latestMidi.title,bpm:latestMidi.bpm,from:latestMidi.window.startBar,to:latestMidi.window.startBar+latestMidi.window.bars-1}}
          onResumeMidi={()=>{setResumeSong(latestMidi?.songId);setMode("midi");setShowHome(false);}}
          {...(homeData.resume ? { resume: homeData.resume } : {})}
          settingsError={settingsError}
          instrument={instrument}
          onInstrumentChange={(next) => void changeSettings({ ...sharedSettings, ...next })}
          week={homeData.week}
          active={showHome}
          onOpen={(next) => { setResumeSong(undefined); setMode(next); setShowHome(false); }}
        />
      </div>
      <StageToolsSlot value={toolsSlot}>
      <StageIdentification value={mode === "midi" ? null : { title: BASS_HOME_MODE_NAMES[mode], art: <BassSleeve mode={mode} /> }}>
      <div className="bass-stage" hidden={showHome}>
        <header className="bass-modebar">
          <button type="button" className="bass-mode-back" onClick={() => setShowHome(true)}>‹ Bass Practice</button>
          <span className="bass-mode-kicker">{mode === "midi" ? "弾いて確かめる" : "聴いてまねる"}</span>
          <div className="bass-mode-name">{BASS_HOME_MODE_NAMES[mode]}</div>
          {STAGE_MODES.has(mode) ? null : <span data-midi-feedback={mode === "midi"} className="bass-mode-badge">{MODE_INFO[mode].badge}</span>}
          {STAGE_MODES.has(mode) ? <span className="bass-mode-desc" aria-hidden="true" /> : <span className="bass-mode-desc">{MODE_INFO[mode].description}</span>}
          <div className="bass-mode-tools">
            {/* P23-62: the open practice's own chips (条件) are drawn here by <StageTools>. */}
            <span ref={setToolsSlot} className="bass-mode-slot" />
            {STAGE_MODES.has(mode) ? <InputChip /> : null}
            <span ref={settingsTrigger}><Popover label="共通の設定" className="bass-instrument-popover" open={settingsOpen} onOpenChange={setSettingsOpen}
              trigger={(props) => <Chip {...props} data-testid="bass-instrument-settings">{instrument.stringCount}弦・{instrument.handedness === "right" ? "右利き" : "左利き"}・{instrument.fretRange.min}〜{instrument.fretRange.max}</Chip>}>
              {instrumentSettings}
            </Popover></span>
            <BassKeyboardHelp mode={mode} />
          </div>
        </header>
      {settingsError ? <p role="alert" className="bass-settings-error">{settingsError}</p> : null}
      {degreeEnabled ? <div className="bass-mode-panel" hidden={mode !== "degree"}><EchoPracticeFrame active={mode === "degree" && !showHome} rail={false}><BassPracticeView {...degreeProps} initialSettings={sharedSettings} onSettingsChange={changeSettings} /></EchoPracticeFrame></div> : null}
      {mode === "rhythm" && rhythmEnabled ? <div className="bass-mode-panel"><EchoPracticeFrame rail={false} active={!showHome}><RhythmPracticeView onAttemptCompleted={onRhythmAttemptCompleted} /></EchoPracticeFrame></div> : null}
      {mode === "root-motion" && rootMotionEnabled ? <div className="bass-mode-panel"><EchoPracticeFrame rail={false} active={!showHome}><RootMotionPracticeView initialSettings={sharedSettings} vaultSnapshots={chordContextEnabled ? (chordContextSnapshot ? [chordContextSnapshot, ...(chordContextSnapshots ?? []).filter((snapshot) => snapshot.signature !== chordContextSnapshot.signature)] : chordContextSnapshots) : undefined} onHistoryRecorded={onRootMotionHistoryRecorded} onNoteCountChange={onRootMotionNoteCountChange} /></EchoPracticeFrame></div> : null}
      {mode === "bassline" && basslineEnabled ? <div className="bass-mode-panel"><EchoPracticeFrame rail={false} active={!showHome}><BasslinePracticeView instrument={instrument} initialWindowBars={degreeProps.initialSettings?.sourceBasslineWindowBars} chordContextSnapshot={enabledChordContextSnapshot} resolveSavedChordNotes={resolveSavedChordNotes} chordContextSnapshots={chordContextEnabled ? chordContextSnapshots : undefined} vaultPickerCandidates={chordContextEnabled ? vaultPickerCandidates : undefined} vaultSourceBasslines={vaultSourceBasslines} chordContextEnabled={chordContextEnabled} onChordContextHistoryRecorded={onChordContextHistoryRecorded} sourceBasslineHistory={sourceBasslineHistory} onSourceBasslineHistoryRecorded={onSourceBasslineHistoryRecorded} onSourceBasslineWindowBarsChange={onSourceBasslineWindowBarsChange} /></EchoPracticeFrame></div> : null}
        {mode === "midi" && midiEnabled ? <div className="bass-mode-panel min-w-0"><MidiBassLibraryView instrument={instrument} active={!showHome} dropped={dropped} clearDrop={()=>setDropped(undefined)} lockDrop={setDropLocked} resumeSong={resumeSong} didResume={setResumeSong} /></div> : null}
      </div>
      </StageIdentification>
      </StageToolsSlot>
    </div>
  );
}
