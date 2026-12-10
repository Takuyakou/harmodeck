// P8.9-02 app shell: integrated title bar (36px), sidebar (232px / 64px) and
// header (56px). Only the content area scrolls. Mock: RHome.dc.html / RHomeCompact.dc.html.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type TransitionEvent } from "react";
import type { AppCopy } from "../i18n";
import { playbackController, type PlaybackController } from "../audio/playbackController";
import { usePlaybackState } from "../hooks/usePlaybackState";
import { useGlobalMidiMonitor } from "../hooks/useGlobalMidiMonitor";
import { MidiConnectionButton } from "./MidiConnectionPanel";
import {
  BassPracticeIcon,
  ChordDojoIcon,
  ErrorIcon,
  HomeIcon,
  ImportIcon,
  LiveMidiIcon,
  PracticeIcon,
  SettingsIcon,
  VaultIcon,
  VoicingLoopIcon,
  type IconComponent,
} from "./icons";
import { MasterVolumeKnob } from "./MasterVolumeKnob";
import { GlobalPreviewSoundSelector } from "./GlobalPreviewSoundSelector";
import { GlobalMetronomeButton } from "./GlobalMetronomeButton";
import { GlobalMidiMonitorMuteButton } from "./GlobalMidiMonitorMuteButton";
import { GlobalBpmField } from "./GlobalBpmField";
import { PlaybackLevelMeter } from "./PlaybackLevelMeter";
import { TitleBar } from "./shell/TitleBar";
import { loadSidebarCollapsed, saveSidebarCollapsed } from "./shell/shellPreferences";

export type AppView =
  | "home"
  | "capture"
  | "library"
  | "detail"
  | "progression-detail"
  | "practice"
  | "settings";
export type SaveStatus = "saved" | "saving" | "unsaved" | "error";

/** Below this window width the sidebar starts as icons only. */
export const SIDEBAR_NARROW_BELOW_PX = 1200;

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
  masterVolume: number;
  onMasterVolumeChange: (value: number) => void;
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

function narrowMedia(): MediaQueryList | undefined {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(`(max-width: ${SIDEBAR_NARROW_BELOW_PX - 1}px)`)
    : undefined;
}

export function AppShell({
  children,
  contentRef,
  controller = playbackController,
  copy,
  masterVolume,
  onMasterVolumeChange,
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
  pageKicker,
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
  const [manualCollapsed, setManualCollapsed] = useState(() => loadSidebarCollapsed());
  const [narrow, setNarrow] = useState(() => narrowMedia()?.matches ?? false);
  const collapsed = manualCollapsed ?? narrow;
  const animating = useSidebarAnimating(collapsed);

  useEffect(() => {
    const media = narrowMedia();
    if (!media) return undefined;
    const update = () => setNarrow(media.matches);
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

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

  const toggleCollapsed = () => {
    const next = !collapsed;
    setManualCollapsed(next);
    saveSidebarCollapsed(next);
  };
  const practiceView = view === "practice";
  const chordDojoActive = practiceView && !voicingLoopActive && !bassPracticeActive && !customDrillActive;
  const activeNav = settingsOpen ? "settings"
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
  useNavMarker(navRef, markerRef, activeNav, collapsed, bassPracticeAvailable);
  useScreenEnter(contentRef, activeNav);

  return (
    <div className="lv-app-frame" data-standard-title-bar={standardTitleBar || undefined} data-sidebar-collapsed={collapsed}>
      {standardTitleBar ? null : <TitleBar onSearch={onSearch} />}
      <div className="lv-app-body">
        <aside
          className="lv-sidebar"
          aria-label="サイドバー"
          data-sidebar={collapsed ? "collapsed" : "expanded"}
          data-sidebar-animating={animating.active || undefined}
          onTransitionEnd={animating.onTransitionEnd}
        >
          <nav ref={navRef} className="lv-sidebar-nav" aria-label="メインメニュー">
            {/* V432-1 U6: one marker (bar + tint) for the current entry; it slides to the entry that becomes current. */}
            <span ref={markerRef} className="lv-nav-marker" data-marker-nav={activeNav ?? undefined} hidden={!activeNav} aria-hidden="true" />
            <NavItem nav="home" label="ホーム" icon={HomeIcon} collapsed={collapsed} active={activeNav === "home"} onClick={() => setView("home")} />
            <p className="lv-sidebar-heading" role={collapsed ? "separator" : undefined} aria-label={collapsed ? "集める" : undefined}>
              <span aria-hidden={collapsed || undefined}>集める</span>
            </p>
            <NavItem nav="capture" label="取り込む" icon={ImportIcon} collapsed={collapsed} active={activeNav === "capture"} onClick={() => setView("capture")} />
            <NavItem nav="vault" label="Deck" icon={VaultIcon} collapsed={collapsed} active={activeNav === "vault"} onClick={() => setView("library")} count={vaultCount} />
            {/* One block for both states so nothing below moves: the heading fades into a rule. */}
            <p className="lv-sidebar-heading" role={collapsed ? "separator" : undefined} aria-label={collapsed ? "練習" : undefined}>
              <span aria-hidden={collapsed || undefined}>練習</span>
            </p>
            <NavItem nav="voicing-loop" label="Voicing Loop" icon={VoicingLoopIcon} collapsed={collapsed} active={activeNav === "voicing-loop"} onClick={openVoicingLoop} mark="VL" />
            <NavItem nav="chord-dojo" label="Chord Dojo" icon={ChordDojoIcon} collapsed={collapsed} active={activeNav === "chord-dojo"} onClick={openChordDojo ?? (() => setView("practice"))} mark="CD" />
            {bassPracticeAvailable ? (
              <NavItem nav="bass-practice" label="Bass Practice" icon={BassPracticeIcon} collapsed={collapsed} active={activeNav === "bass-practice"} onClick={openBassPractice ?? (() => setView("practice"))} mark="BP" />
            ) : null}
            <NavItem nav="custom-drill" label="Custom Drill" icon={PracticeIcon} collapsed={collapsed} active={activeNav === "custom-drill"} onClick={openCustomDrill ?? (() => setView("practice"))} mark="DR" />
            <div className="lv-sidebar-rule" role="separator" />
            <NavItem nav="live-midi" label="Live MIDI" icon={LiveMidiIcon} collapsed={collapsed} active={false} onClick={openLiveMidi} />

            <NavItem nav="settings" label="設定" icon={SettingsIcon} collapsed={collapsed} active={activeNav === "settings"} onClick={openSettings} />
          </nav>
          <div className="lv-sidebar-footer">
            <button
              type="button"
              className="lv-sidebar-toggle lv-tip-host"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "サイドバーを広げる" : "サイドバーを狭める"}
              aria-expanded={!collapsed}
              data-sidebar-toggle
            >
              <SidebarToggleGlyph collapsed={collapsed} />
            </button>
          </div>
        </aside>

        <div className="lv-app-column">
          <header className="lv-app-header">
            <div className="lv-app-header-leading">
              {pageKicker ? (
                <div className="lv-app-header-name">
                  <span className="lv-kicker lv-app-header-kicker">{pageKicker}</span>
                  <p className="lv-app-header-title">{pageTitle}</p>
                </div>
              ) : <p className="lv-app-header-title">{pageTitle}</p>}
              {pageSubtitle ? <span className="lv-app-header-subtitle">{pageSubtitle}</span> : null}
              {view === "capture" ? <div id="capture-mode-tabs-host" data-testid="capture-mode-tabs-frame" className="shrink-0" /> : null}
              {pageNavigation && collapsed ? <div className="lv-header-practice-tabs hidden min-w-0 lg:block">{pageNavigation}</div> : null}
            </div>
            <div className="lv-app-header-actions" data-global-actions>
              <MidiConnectionButton openSettings={openMidiSettings} />
              <GlobalPreviewSoundSelector copy={copy} />
              <GlobalMidiMonitorMuteButton />
              <GlobalBpmField />
              <GlobalMetronomeButton />
              <div className="lv-volume-group" role="group" aria-label={copy.nav.masterVolume}>
                <MasterVolumeKnob value={masterVolume} onChange={onMasterVolumeChange} label={copy.nav.masterVolume} />
                <PlaybackLevelMeter
                  label={copy.nav.previewLevel}
                  masterVolume={masterVolume}
                  status={playback.status}
                  stopLabel={copy.nav.stopPlaying}
                  onStop={() => controller.stop()}
                />
              </div>
              <SaveStatusMark status={saveStatus} copy={copy} />
            </div>
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}

function NavItem({
  active,
  collapsed,
  icon: Icon,
  label,
  nav,
  onClick,
  mark,
  count,
}: {
  active: boolean;
  collapsed: boolean;
  icon: IconComponent;
  label: string;
  nav: string;
  onClick: () => void;
  mark?: "VL" | "CD" | "BP" | "DR";
  count?: number;
}) {
  // The tooltip is position: fixed (the nav scrolls, so an absolute one would widen it); place it on hover/focus.
  const placeTooltip = (event: { currentTarget: HTMLButtonElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--lv-nav-tip-top", `${box.top + box.height / 2}px`);
  };
  return (
    <button
      type="button"
      className={`lv-nav-item${collapsed ? " lv-tooltip-host" : ""}`}
      aria-current={active ? "page" : undefined}
      // P23-09 X1: while narrow the label is the row's accessible name (the visible name is hidden then).
      aria-label={collapsed ? label : undefined}
      data-nav={nav}
      onClick={onClick}
      onPointerEnter={collapsed ? placeTooltip : undefined}
      onFocus={collapsed ? placeTooltip : undefined}
    >
      {mark ? (
        <svg className="lv-nav-mark" data-mark={mark} width={24} height={24} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <rect width="24" height="24" rx="7" />
          <text x="12" y="15.6" textAnchor="middle">{mark}</text>
        </svg>
      ) : <Icon size={19} />}
      {/* Always rendered so it can fade with the width; icons never move sideways. */}
      <span className="lv-nav-label" aria-hidden={collapsed || undefined}>{label}</span>
      {count !== undefined && count > 0 ? <span className="lv-nav-count" aria-hidden="true" data-testid={`nav-${nav}-count`}>{count}</span> : null}
      {collapsed ? <span aria-hidden="true" className="lv-tooltip lv-tooltip-right">{label}</span> : null}
    </button>
  );
}

/**
 * True while the sidebar width animates after a toggle or the 1200px auto switch, so tests and
 * screenshots can wait for layout to settle. Never set on first render or with reduced motion.
 */
function useSidebarAnimating(collapsed: boolean) {
  const [active, setActive] = useState(false);
  const previous = useRef(collapsed);
  useEffect(() => {
    if (previous.current === collapsed) return undefined;
    previous.current = collapsed;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    setActive(true);
    const fallback = window.setTimeout(() => setActive(false), 500);
    return () => window.clearTimeout(fallback);
  }, [collapsed]);
  const onTransitionEnd = (event: TransitionEvent<HTMLElement>) => {
    if (event.target === event.currentTarget && event.propertyName === "width") setActive(false);
  };
  return { active, onTransitionEnd };
}

/**
 * V432-1 U6: puts the marker on the current entry. It slides (CSS transition) only when the current entry changes;
 * on first paint, after a resize, a fold or a hidden marker it is put in place at once.
 */
function useNavMarker(
  navRef: RefObject<HTMLElement | null>,
  markerRef: RefObject<HTMLSpanElement | null>,
  activeNav: string | null,
  collapsed: boolean,
  layoutKey: unknown,
) {
  const placedNav = useRef<string | null>(null);
  const place = useRef((slide: boolean) => {
    const nav = navRef.current;
    const marker = markerRef.current;
    const key = marker?.dataset.markerNav;
    const item = key ? nav?.querySelector<HTMLElement>(`.lv-nav-item[data-nav="${key}"]`) : null;
    if (!marker || !item) {
      placedNav.current = null;
      return;
    }
    const sliding = slide && placedNav.current !== null && placedNav.current !== key;
    placedNav.current = key ?? null;
    if (!sliding) marker.style.transition = "none";
    marker.style.transform = `translateY(${item.offsetTop}px)`;
    if (!sliding) {
      void marker.offsetHeight; // commit the jump before the transition comes back
      marker.style.transition = "";
    }
  });
  useLayoutEffect(() => place.current(true), [activeNav]);
  useLayoutEffect(() => place.current(false), [collapsed, layoutKey]);
  useEffect(() => {
    const onResize = () => place.current(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
}

/** V432-1 U6: the fixture build fades screens in only with ?motion=1, so other specs never measure a fading screen. */
const SCREEN_ENTER_ENABLED = import.meta.env.VITE_P527_E2E_FIXTURE !== "1"
  || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("motion") === "1");

/** V432-1 U6: when the screen (the current sidebar entry) changes, the content box fades in; it is never re-created. */
function useScreenEnter(contentRef: RefObject<HTMLElement | null> | undefined, activeNav: string | null) {
  const previous = useRef(activeNav);
  useEffect(() => {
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

function SidebarToggleGlyph({ collapsed }: { collapsed: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 5.5h15v13h-15zM9.5 5.5v13" />
      <path d={collapsed ? "M13 10l2 2-2 2" : "M15 10l-2 2 2 2"} />
    </svg>
  );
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
