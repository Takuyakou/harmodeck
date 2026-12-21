import { HoverTip } from "./ui/HoverTip";
// R6: one horizontal navigation for both title-bar modes. Only the work area scrolls.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import type { AppCopy } from "../i18n";
import { playbackController, type PlaybackController } from "../audio/playbackController";
import { usePlaybackState } from "../hooks/usePlaybackState";
import { useGlobalMidiMonitor } from "../hooks/useGlobalMidiMonitor";
import { MidiConnectionButton } from "./MidiConnectionPanel";
import {
  BassPracticeIcon,
  ChevronLeftIcon,
  ChordDojoIcon,
  ErrorIcon,
  GearIcon,
  HomeIcon,
  ImportIcon,
  LiveMidiIcon,
  PracticeIcon,
  SearchIcon,
  VaultIcon,
  VoicingLoopIcon,
  type IconComponent,
} from "./icons";
import { useAppMuted, setAppMuted } from "../audio/audioMutePreference";
import { setMidiMonitorMuted, useMidiMonitorMute } from "../audio/midiMonitorMutePreference";
import { VolumeBusGroup } from "./VolumeBusGroup";
import { GlobalPreviewSoundSelector } from "./GlobalPreviewSoundSelector";
import { GlobalMetronomeButton } from "./GlobalMetronomeButton";
import { GlobalBpmField } from "./GlobalBpmField";
import { PlaybackLevelMeter } from "./PlaybackLevelMeter";
import { TitleBar, TitleBarBrand } from "./shell/TitleBar";

export type AppView =
  | "home"
  | "capture"
  | "library"
  | "detail"
  | "progression-detail"
  | "practice"
  | "song-practice"
  | "settings";
export type SaveStatus = "saved" | "saving" | "unsaved" | "error";

/**
 * V433 U23: a mode's screens say whether they sit on that mode's menu. The shell then draws the header's name as a
 * button that goes back to it (and plain text while the menu itself is showing).
 */
const ScreenMenuContext = createContext<(atMenu: boolean) => void>(() => undefined);

export function useScreenMenu(atMenu: boolean): void {
  const declare = useContext(ScreenMenuContext);
  // Before the paint, so a sub-screen's first frame already shows the button (and a menu's never shows it).
  useLayoutEffect(() => { declare(atMenu); }, [atMenu, declare]);
}

const EditionContext = createContext<(edition?: string) => void>(() => undefined);

/** Keep the catalogue number with the route that owns it, including internal Dojo screens. */
export function useEdition(edition?: string) {
  const setEdition = useContext(EditionContext);
  useLayoutEffect(() => {
    setEdition(edition);
    return () => setEdition(undefined);
  }, [edition, setEdition]);
}

interface AppShellProps {
  view: AppView;
  setView: (view: AppView) => void;
  openLiveMidi: () => void;
  /** 「詳しい設定…」 in the MIDI panel: the Live MIDI settings dialog. */
  openMidiSettings: () => void;
  openSettings: () => void;
  openVoicingLoop: () => void;
  openChordDojo?: () => void;
  openBassPractice?: () => void;
  openCustomDrill?: () => void;
  onSearch?: () => void;
  voicingLoopActive?: boolean;
  bassPracticeActive?: boolean;
  bassPracticeAvailable?: boolean;
  customDrillActive?: boolean;
  settingsOpen?: boolean;
  /** 「標準のタイトルバーを使う」: the OS draws the title bar, so the shell does not. */
  standardTitleBar?: boolean;
  /** P23-02 §3: the number of progressions, shown beside Vault. */
  vaultCount?: number;
  copy: AppCopy;
  saveStatus: SaveStatus;
  /** V433 FIX1 §4: the app's own sound (the old master volume) and the MIDI keyboard's own sound. */
  appVolume: number;
  onAppVolumeChange: (value: number) => void;
  midiKeyboardVolume: number;
  onMidiKeyboardVolumeChange: (value: number) => void;
  pageTitle: string;
  /** Small text beside the title, e.g. today's date on Home. */
  pageSubtitle?: string;
  /** V432-1 U5: a small line above the title saying what the screen is for. */
  pageKicker?: string;
  pageNavigation?: ReactNode;
  /** V432-1 U6: the content box that fades in when the screen changes (never re-created). */
  contentRef?: RefObject<HTMLElement | null>;
  children?: ReactNode;
  controller?: PlaybackController;
}

export function AppShell({
  children,
  contentRef,
  controller = playbackController,
  copy,
  appVolume,
  onAppVolumeChange,
  midiKeyboardVolume,
  onMidiKeyboardVolumeChange,
  onSearch = () => undefined,
  openLiveMidi,
  openMidiSettings,
  openSettings,
  openVoicingLoop,
  openChordDojo,
  openBassPractice,
  openCustomDrill,
  pageNavigation,
  pageTitle,
  pageSubtitle,
  pageKicker: defaultKicker,
  saveStatus,
  settingsOpen = false,
  standardTitleBar = false,
  setView,
  view,
  voicingLoopActive = false,
  bassPracticeActive = false,
  bassPracticeAvailable = true,
  customDrillActive = false,
  vaultCount,
}: AppShellProps) {
  const playback = usePlaybackState(controller);
  // V430-FIX3 §1: one keyboard sound for the whole window, whichever screen the player is on.
  useGlobalMidiMonitor();
  // V433 FIX1 §4: the two icons are the mute buttons of the two volume groups; a knob moved while its bus is muted
  // unmutes it to the value the player just chose.
  const appMuted = useAppMuted();
  const midiKeyboardMuted = useMidiMonitorMute();
  const changeAppVolume = (value: number) => {
    if (appMuted) setAppMuted(false);
    onAppVolumeChange(value);
  };
  const changeMidiKeyboardVolume = (value: number) => {
    if (midiKeyboardMuted) setMidiMonitorMuted(false);
    onMidiKeyboardVolumeChange(value);
  };
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k" && !event.isComposing) {
        event.preventDefault();
        onSearchRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const practiceView = view === "practice";
  const chordDojoActive = practiceView && !voicingLoopActive && !bassPracticeActive && !customDrillActive;
  const activeNav = settingsOpen || view === "settings" ? "settings"
    : view === "song-practice" ? "song-practice"
    : view === "home" ? "home"
    : view === "capture" ? "capture"
    : view === "library" || view === "detail" || view === "progression-detail" ? "vault"
    : voicingLoopActive ? "voicing-loop"
    : chordDojoActive ? "chord-dojo"
    : bassPracticeActive ? "bass-practice"
    : customDrillActive ? "custom-drill"
    : null;
  const navRef = useRef<HTMLElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  useNavMarker(navRef, markerRef, activeNav, bassPracticeAvailable);
  useScreenEnter(contentRef, activeNav === "vault" ? view : activeNav);

  // V433 U23: on a mode's inner screen the header's name becomes a button back to that mode's menu (the same
  // action as its global navigation entry, so the unsaved check runs). On the menu itself, and on Home / Settings, it is
  // plain text. Deck's menu is the library list; the practice modes say so themselves (`useScreenMenu`).
  const [atModeMenu, setAtModeMenu] = useState(true);
  const [edition, setEdition] = useState<string>();
  const pageKicker = edition ?? (view === "progression-detail" || view === "detail" ? "HD–01　/　進行の編集"
    : activeNav === "voicing-loop" && !atModeMenu ? "HD–VL　/　Voicing Loop" : defaultKicker);
  const titleReturn = (() => {
    if (activeNav === "vault") return view === "library" ? undefined : { label: "Deck", run: () => setView("library") };
    if (activeNav === "voicing-loop" && !atModeMenu) return { label: "Voicing Loop", run: openVoicingLoop };
    if (activeNav === "chord-dojo" && !atModeMenu) return { label: "Chord Dojo", run: openChordDojo ?? (() => setView("practice")) };
    if (activeNav === "bass-practice" && !atModeMenu) return { label: "Bass Practice", run: openBassPractice ?? (() => setView("practice")) };
    if (activeNav === "custom-drill" && !atModeMenu) return { label: "Custom Drill", run: openCustomDrill ?? (() => setView("practice")) };
    // The song list is Song Practice's menu; the nav entry already goes back to it.
    if (activeNav === "song-practice" && !atModeMenu) return { label: "Song Practice", run: () => setView("song-practice") };
    return undefined;
  })();
  const title = titleReturn ? (
    <button type="button" className="lv-app-header-home lv-tip-host" data-mode={activeNav ?? undefined}
      aria-label={[pageKicker, `${titleReturn.label} のメニューへ`].filter(Boolean).join(" ")} onClick={titleReturn.run}>
      <ChevronLeftIcon className="lv-app-header-home-chevron" size={16} />
      {/* The small line is part of the button (U23), so it keeps the name's left edge next to the chevron. */}
      {pageKicker ? (
        <span className="lv-app-header-name">
          <span className="lv-kicker lv-app-header-kicker">{pageKicker}</span>{" "}
          <span className="lv-app-header-title">{pageTitle}</span>
        </span>
      ) : <span className="lv-app-header-title">{pageTitle}</span>}
      <span className="lv-tip lv-tip-bottom" data-tip={`${titleReturn.label} のメニューへ`} aria-hidden="true" />
    </button>
  ) : <p className="lv-app-header-title">{pageTitle}</p>;

  const navigation = (
    <nav ref={navRef} className="lv-top-nav" aria-label="メインメニュー" onKeyDown={moveNavigationFocus}>
      <span ref={markerRef} className="lv-nav-marker" data-marker-nav={activeNav ?? undefined} hidden={!activeNav} aria-hidden="true" />
      <div className="lv-top-nav-primary">
        <NavItem nav="home" label="ホーム" icon={HomeIcon} active={activeNav === "home"} onClick={() => setView("home")} />
        <NavItem nav="capture" label="取り込む" icon={ImportIcon} active={activeNav === "capture"} onClick={() => setView("capture")} />
        <NavItem nav="vault" label="Deck" icon={VaultIcon} active={activeNav === "vault"} onClick={() => setView("library")} count={vaultCount} />
        <NavItem nav="voicing-loop" label="Voicing Loop" icon={VoicingLoopIcon} active={activeNav === "voicing-loop"} onClick={openVoicingLoop} mark="VL" />
        <NavItem nav="chord-dojo" label="Chord Dojo" icon={ChordDojoIcon} active={activeNav === "chord-dojo"} onClick={openChordDojo ?? (() => setView("practice"))} mark="CD" />
        {bassPracticeAvailable ? (
          <NavItem nav="bass-practice" label="Bass Practice" icon={BassPracticeIcon} active={activeNav === "bass-practice"} onClick={openBassPractice ?? (() => setView("practice"))} mark="BP" />
        ) : null}
        <NavItem nav="custom-drill" label="Custom Drill" icon={PracticeIcon} active={activeNav === "custom-drill"} onClick={openCustomDrill ?? (() => setView("practice"))} mark="DR" />
        <NavItem nav="song-practice" label="Song Practice" icon={PracticeIcon} active={activeNav === "song-practice"} onClick={() => setView("song-practice")} mark="SP" />
      </div>
      {!standardTitleBar ? <span className="lv-top-nav-drag" aria-hidden="true" data-tauri-drag-region /> : null}
      <div className="lv-top-nav-utilities">
        <button type="button" className="lv-nav-item lv-nav-search lv-tip-host" aria-label="検索" aria-keyshortcuts="Control+K Meta+K"
          data-titlebar-search onClick={onSearch}>
          <SearchIcon size={17} />
          <HoverTip>検索 (Ctrl+K)</HoverTip>
        </button>
        <NavItem nav="live-midi" label="Live MIDI" icon={LiveMidiIcon} active={false} onClick={openLiveMidi} />
        <NavItem nav="settings" label="設定" icon={GearIcon} active={activeNav === "settings"} onClick={openSettings} />
      </div>
    </nav>
  );

  return (
    <div className="lv-app-frame" data-standard-title-bar={standardTitleBar || undefined}>
      {standardTitleBar ? (
        <div className="lv-native-navigation"><TitleBarBrand />{navigation}</div>
      ) : <TitleBar>{navigation}</TitleBar>}
      <div className="lv-app-body">
        <div className="lv-app-column">
          <header className="lv-app-header">
            <div className="lv-app-header-leading" data-edition={pageKicker?.startsWith("HD–") || undefined} id={view === "song-practice" ? "song-practice-heading" : undefined}>
              {pageKicker && !titleReturn ? (
                <div className="lv-app-header-name">
                  <span className="lv-kicker lv-app-header-kicker">{pageKicker}</span>
                  {title}
                </div>
              ) : title}
              {pageSubtitle ? <span className="lv-app-header-subtitle">{pageSubtitle}</span> : null}
              {view === "capture" ? <div id="capture-mode-tabs-host" data-testid="capture-mode-tabs-frame" className="shrink-0" /> : null}
              {pageNavigation ? <div className="lv-header-practice-tabs hidden min-w-0 lg:block">{pageNavigation}</div> : null}
            </div>
            <div className="lv-app-header-actions" data-global-actions>
              <MidiConnectionButton openSettings={openMidiSettings} />
              <GlobalPreviewSoundSelector copy={copy} />
              <GlobalBpmField songPractice={view === "song-practice"} />
              <GlobalMetronomeButton />
              {/* V433 FIX1 §4: 「アプリの音」 (with the level meter) then 「MIDI 鍵盤の音」, then the save mark. */}
              <VolumeBusGroup
                bus="app"
                value={appVolume}
                muted={appMuted}
                onChange={changeAppVolume}
                onToggleMute={() => setAppMuted(!appMuted)}
                meter={(
                  <PlaybackLevelMeter
                    label={copy.nav.previewLevel}
                    masterVolume={appMuted ? 0 : appVolume}
                    status={playback.status}
                    stopLabel={copy.nav.stopPlaying}
                    onStop={() => controller.stop()}
                  />
                )}
              />
              <VolumeBusGroup
                bus="midi"
                value={midiKeyboardVolume}
                muted={midiKeyboardMuted}
                onChange={changeMidiKeyboardVolume}
                onToggleMute={() => setMidiMonitorMuted(!midiKeyboardMuted)}
              />
              <SaveStatusMark status={saveStatus} copy={copy} />
            </div>
          </header>
          <ScreenMenuContext.Provider value={setAtModeMenu}><EditionContext.Provider value={setEdition}>{children}</EditionContext.Provider></ScreenMenuContext.Provider>
        </div>
      </div>
    </div>
  );
}

const practiceMarks = {
  VL: "M3 10a9 9 0 0 1 15-5l2 2m0-5v5h-5M21 14a9 9 0 0 1-15 5l-2-2m0 5v-5h5M9 12h6m-4-3h2m-2 6h2",
  CD: "M15 17V2M5 8h3M5 13h3M5 18h3",
  BP: "M5 3v18M10 3v18M14.5 3v18M19 3v18M3 8h18M3 16h18",
  DR: "M3 4h18v16H3zM9 4v16m6-16v16M3 12h18M5.5 8h1M11.5 16h1M17.5 8h1",
  SP: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5 9l4 .5m6 0 4-.5M5 13l4 .5m6 0 4-.5",
};

function NavItem({
  active, icon: Icon, label, nav, onClick, mark, count,
}: {
  active: boolean;
  icon: IconComponent;
  label: string;
  nav: string;
  onClick: () => void;
  mark?: "VL" | "CD" | "BP" | "DR" | "SP";
  count?: number;
}) {
  return (
    <button type="button" className="lv-nav-item lv-tip-host" aria-label={nav === "vault" ? undefined : label}
      aria-current={active ? "page" : undefined} data-nav={nav} onClick={onClick}>
      {mark ? (
        <svg className="lv-nav-mark" data-mark={mark} width={24} height={24} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d={practiceMarks[mark]} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"/>
          {mark === "CD" && [7, 12, 17].map(y => <ellipse key={y} cx="12" cy={y} rx="3.7" ry="2.2" transform={`rotate(-18 12 ${y})`} fill="currentColor"/>)}
        </svg>
      ) : <Icon size={18} aria-hidden="true" />}
      <span className="lv-nav-label">{label}</span>
      <HoverTip end={nav === "settings"}>{label}</HoverTip>
      {count !== undefined && count > 0 ? <span className="lv-nav-count" aria-hidden="true" data-testid={`nav-${nav}-count`}>{count}</span> : null}
    </button>
  );
}

/** A regular navigation landmark: Tab and activation work normally. Horizontal arrows move focus only. */
function moveNavigationFocus(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  event.preventDefault();
  buttons[next]?.focus();
}

/** One underline follows the active button, without sliding on resize or wrapping. */
function useNavMarker(
  navRef: RefObject<HTMLElement | null>,
  markerRef: RefObject<HTMLSpanElement | null>,
  activeNav: string | null,
  layoutKey: unknown,
) {
  const placed = useRef<string | null>(null);
  const place = useRef((slide: boolean) => {
    const nav = navRef.current;
    const marker = markerRef.current;
    const key = marker?.dataset.markerNav ?? null;
    const item = key ? nav?.querySelector<HTMLElement>(`.lv-nav-item[data-nav="${key}"]`) : null;
    if (!nav || !marker || !item) {
      placed.current = null;
      return;
    }
    const sliding = slide && placed.current !== null && placed.current !== key;
    placed.current = key;
    const box = item.getBoundingClientRect();
    const left = box.left - nav.getBoundingClientRect().left + nav.scrollLeft;
    // Move the two edges on the same easing clock; separately animating width can let
    // an older wide marker overrun the right-most compact destination mid-transition.
    const transform = `translateX(${left}px) scaleX(${box.width})`;
    if (marker.style.transform === transform) return;
    if (!sliding) marker.style.transition = "none";
    marker.style.transform = transform;
    if (!sliding) {
      void marker.offsetHeight;
      marker.style.transition = "";
    }
  });
  useLayoutEffect(() => place.current(true), [activeNav]);
  useLayoutEffect(() => place.current(false), [layoutKey]);
  useEffect(() => {
    let live = true;
    const onResize = () => { if (live) place.current(false); };
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(onResize);
    if (navRef.current) observer?.observe(navRef.current);
    document.fonts?.ready.then(onResize);
    window.addEventListener("resize", onResize);
    return () => {
      live = false;
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [navRef]);
}

/** V432-1 U6: the fixture build fades screens in only with ?motion=1, so other specs never measure a fading screen. */
const SCREEN_ENTER_ENABLED = import.meta.env.VITE_P527_E2E_FIXTURE !== "1"
  || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("motion") === "1");

/** V432-1 U6: when the screen (the current navigation entry) changes, the content box fades in; it is never re-created. */
function useScreenEnter(contentRef: RefObject<HTMLElement | null> | undefined, activeNav: string | null) {
  const previous = useRef(activeNav);
  useLayoutEffect(() => {
    if (previous.current === activeNav) return undefined;
    previous.current = activeNav;
    const box = contentRef?.current;
    if (!box || !SCREEN_ENTER_ENABLED) return undefined;
    box.removeAttribute("data-screen-enter");
    void box.offsetHeight; // restart when screens change quickly
    box.setAttribute("data-screen-enter", "");
    const done = () => box.removeAttribute("data-screen-enter");
    const onEnd = (event: AnimationEvent) => {
      if (event.target === box) done();
    };
    box.addEventListener("animationend", onEnd);
    const fallback = window.setTimeout(done, 400);
    return () => {
      box.removeEventListener("animationend", onEnd);
      window.clearTimeout(fallback);
    };
  }, [activeNav, contentRef]);
}

/**
 * V401-01: a local save settles in 500ms, so 「未保存」/「保存中…」 only flickered in the header. Only a real
 * failure (「保存できません」) is shown now; the wrapper and `data-save-status` stay for the tests and for the
 * CSS that opens the mark to the left (`.lv-save-status { order: -1 }`).
 */
function SaveStatusMark({ copy, status }: { status: SaveStatus; copy: AppCopy }) {
  const failed = status === "error";
  return (
    <span
      className="lv-save-status"
      role="status"
      aria-live="polite"
      aria-label={failed ? copy.save.error : undefined}
      data-save-status={status}
    >
      {failed ? (
        <>
          <ErrorIcon size={14} />
          <span className="hidden whitespace-nowrap xl:inline">{copy.save.error}</span>
        </>
      ) : null}
    </span>
  );
}
