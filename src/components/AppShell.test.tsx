// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPlaybackController,
  type PlaybackAudioDriver,
} from "../audio/playbackController";
import type { PreviewLifecycleCallbacks } from "../audio/chordPreview";
import { setAppMuted } from "../audio/audioMutePreference";
import { setMidiMonitorMuted } from "../audio/midiMonitorMutePreference";
import { appCopy } from "../i18n";
import { connectionController } from "../liveMidi/connectionController";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { AppShell, useScreenMenu, type AppView, type SaveStatus } from "./AppShell";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

function mockNarrow(narrow: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: narrow && query.includes("max-width"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  setAppMuted(false);
  setMidiMonitorMuted(false);
  mockNarrow(false);
});

afterEach(() => {
  document.body.innerHTML = "";
});

async function renderShell({
  view = "home",
  saveStatus = "saved",
  controller,
  setView = vi.fn(),
  openVoicingLoop = vi.fn(),
  openLiveMidi = vi.fn(),
  openMidiSettings = vi.fn(),
  voicingLoopActive = false,
  openSettings = vi.fn(),
  onSearch = vi.fn(),
  settingsOpen = false,
  standardTitleBar = false,
  appVolume = 100,
  onAppVolumeChange = vi.fn(),
  midiKeyboardVolume = 100,
  onMidiKeyboardVolumeChange = vi.fn(),
  vaultCount,
  pageKicker,
  pageTitle = "ホーム",
  openChordDojo,
  children,
}: {
  view?: AppView;
  saveStatus?: SaveStatus;
  controller?: ReturnType<typeof createPlaybackController>;
  setView?: (view: AppView) => void;
  openVoicingLoop?: () => void;
  openLiveMidi?: () => void;
  openMidiSettings?: () => void;
  voicingLoopActive?: boolean;
  openSettings?: () => void;
  onSearch?: () => void;
  settingsOpen?: boolean;
  standardTitleBar?: boolean;
  appVolume?: number;
  onAppVolumeChange?: (value: number) => void;
  midiKeyboardVolume?: number;
  onMidiKeyboardVolumeChange?: (value: number) => void;
  vaultCount?: number;
  pageKicker?: string;
  pageTitle?: string;
  openChordDojo?: () => void;
  children?: ReactNode;
} = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(
    <AppShell
      view={view}
      setView={setView}
      openLiveMidi={openLiveMidi}
      openMidiSettings={openMidiSettings}
      openVoicingLoop={openVoicingLoop}
      openSettings={openSettings}
      onSearch={onSearch}
      settingsOpen={settingsOpen}
      standardTitleBar={standardTitleBar}
      voicingLoopActive={voicingLoopActive}
      copy={appCopy.ja}
      saveStatus={saveStatus}
      appVolume={appVolume}
      onAppVolumeChange={onAppVolumeChange}
      midiKeyboardVolume={midiKeyboardVolume}
      onMidiKeyboardVolumeChange={onMidiKeyboardVolumeChange}
      controller={controller}
      vaultCount={vaultCount}
      pageTitle={pageTitle}
      pageKicker={pageKicker}
      {...(openChordDojo ? { openChordDojo } : {})}
    >
      {children ?? <main id="test-content">Content</main>}
    </AppShell>,
  ));
  return { container, root };
}

const navKeys = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[data-nav]")].map((item) => item.dataset.nav);

describe("header's name (V433 U23)", () => {
  it("goes back to Deck's list from a detail screen", async () => {
    const setView = vi.fn();
    const { container, root } = await renderShell({ view: "detail", setView, pageTitle: "Deck" });
    const button = container.querySelector<HTMLButtonElement>("button.lv-app-header-home");
    expect(button?.getAttribute("aria-label")).toBe("HD–01　/　進行の編集 Deck のメニューへ");
    expect(button?.querySelector(".lv-app-header-title")?.textContent).toBe("Deck");
    await act(async () => button?.click());
    expect(setView).toHaveBeenCalledWith("library");
    await act(async () => root.unmount());
  });

  it("stays plain text on Deck's list, Home and Settings", async () => {
    for (const view of ["library", "home", "settings"] as AppView[]) {
      const { container, root } = await renderShell({ view, pageTitle: "Deck" });
      expect(container.querySelector("button.lv-app-header-home")).toBeNull();
      expect(container.querySelector(".lv-app-header-title")?.tagName).toBe("P");
      await act(async () => root.unmount());
    }
  });

  it("is a button only while a practice mode is on an inner screen", async () => {
    function Inner() { useScreenMenu(false); return null; }
    function Menu() { useScreenMenu(true); return null; }
    const openChordDojo = vi.fn();
    const inner = await renderShell({ view: "practice", pageTitle: "Chord Dojo", openChordDojo, children: <Inner /> });
    const button = inner.container.querySelector<HTMLButtonElement>("button.lv-app-header-home");
    expect(button?.getAttribute("aria-label")).toBe("Chord Dojo のメニューへ");
    await act(async () => button?.click());
    expect(openChordDojo).toHaveBeenCalledOnce();
    await act(async () => inner.root.unmount());

    const menu = await renderShell({ view: "practice", pageTitle: "Chord Dojo", openChordDojo, children: <Menu /> });
    expect(menu.container.querySelector("button.lv-app-header-home")).toBeNull();
    await act(async () => menu.root.unmount());
  });
});

describe("AppShell (P8.9-02)", () => {
  it("keeps the save mark empty unless the local save really failed", async () => {
    for (const status of ["saved", "saving", "unsaved"] as const) {
      const { container, root } = await renderShell({ saveStatus: status });
      const quiet = container.querySelector(`[data-save-status="${status}"]`);
      expect(quiet?.getAttribute("role")).toBe("status");
      expect(quiet?.textContent).toBe("");
      expect(quiet?.getAttribute("aria-label")).toBeNull();
      await act(async () => root.unmount());
    }

    const { container, root } = await renderShell({ saveStatus: "error" });
    const failed = container.querySelector('[data-save-status="error"]');
    expect(failed?.getAttribute("aria-label")).toBe("保存できません");
    expect(failed?.textContent).toContain("保存できません");
    await act(async () => root.unmount());
  });

  it("lists the Japanese top navigation in the mock order with stable data-nav hooks", async () => {
    const openSettings = vi.fn();
    const { container, root } = await renderShell({ view: "detail", openSettings });
    expect(navKeys(container)).toEqual(["home", "capture", "vault", "voicing-loop", "chord-dojo", "bass-practice", "custom-drill", "song-practice", "live-midi", "settings"]);
    expect([...container.querySelectorAll("[data-nav]")].map((item) => item.querySelector(".lv-nav-label")?.textContent)).toEqual([
      "ホーム", "取り込む", "Deck", "Voicing Loop", "Chord Dojo", "Bass Practice", "Custom Drill", "Song Practice", "Live MIDI", "設定", // V432-2 U16: the screen word is Deck now (was Vault)
    ]);
    expect(container.textContent).not.toMatch(/WORKSPACE|SYSTEM/);
    expect(container.querySelector('[aria-current="page"]')?.getAttribute("data-nav")).toBe("vault");
    const create = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.title === "+ Idea");
    expect(create).toBeUndefined();
    await act(async () => container.querySelector<HTMLButtonElement>('[data-nav="settings"]')?.click());
    expect(openSettings).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
  });

  it("gives only the active practice item current-page semantics", async () => {
    const openVoicingLoop = vi.fn();
    const { container, root } = await renderShell({ view: "practice", openVoicingLoop, voicingLoopActive: true });
    expect([...container.querySelectorAll('[aria-current="page"]')].map((item) => item.getAttribute("data-nav"))).toEqual(["voicing-loop"]);
    await act(async () => container.querySelector<HTMLButtonElement>('[data-nav="voicing-loop"]')?.click());
    expect(openVoicingLoop).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
  });

  it("marks Settings as the active destination while the dialog is open", async () => {
    const { container, root } = await renderShell({ settingsOpen: true });
    expect(container.querySelector('[aria-current="page"]')?.getAttribute("data-nav")).toBe("settings");
    await act(async () => root.unmount());
  });

  it("V432-1 U6: one sliding marker follows the current entry", async () => {
    for (const [props, nav] of [
      [{ settingsOpen: true }, "settings"],
      [{ view: "progression-detail" }, "vault"],
      [{ view: "practice", voicingLoopActive: true }, "voicing-loop"],
      [{ view: "practice" }, "chord-dojo"],
    ] as const) {
      const { container, root } = await renderShell(props);
      const markers = container.querySelectorAll(".lv-nav-marker");
      expect(markers).toHaveLength(1);
      expect(markers[0]?.getAttribute("data-marker-nav"), nav).toBe(nav);
      expect(markers[0]?.hasAttribute("hidden"), nav).toBe(false);
      expect(container.querySelector('[aria-current="page"]')?.getAttribute("data-nav"), nav).toBe(nav);
      await act(async () => root.unmount());
    }
  });

  it("exposes one labelled horizontal landmark and ignores stale rail preferences", async () => {
    window.localStorage.setItem("loop-vault:sidebar-collapsed:v1", JSON.stringify({ version: 1, value: true }));
    const { container, root } = await renderShell();
    const nav = container.querySelector('nav[aria-label="メインメニュー"]');
    expect(nav).not.toBeNull();
    expect(nav?.querySelector('[data-nav="capture"]')?.getAttribute("aria-label")).toBe("取り込む");
    expect(container.querySelector("[data-sidebar-toggle]")).toBeNull();
    expect(container.querySelectorAll("[data-titlebar-search]")).toHaveLength(1);
    const home = nav?.querySelector<HTMLButtonElement>('[data-nav="home"]');
    const capture = nav?.querySelector<HTMLButtonElement>('[data-nav="capture"]');
    home?.focus();
    home?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(capture);
    expect(home?.getAttribute("aria-current")).toBe("page");
    await act(async () => root.unmount());
  });

  it("V433 FIX1 §4: the piano icon is the MIDI keyboard's mute button and keeps the old stored switch", async () => {
    const { container, root } = await renderShell();
    const mute = container.querySelector<HTMLButtonElement>('[data-testid="global-midi-mute"]')!;
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    expect(mute.getAttribute("data-muted")).toBeNull();
    // The spec fixes the label; the state is carried by aria-pressed.
    expect(mute.getAttribute("aria-label")).toBe("MIDI 鍵盤の音を消す");
    expect(mute.getAttribute("title")).toBeNull();
    expect(mute.querySelector("svg")).not.toBeNull();
    expect(mute.querySelector(".lv-volume-mute-slash")).toBeNull();
    const tip = () => container.querySelector("[data-volume-mute-tooltip='midi']")?.getAttribute("data-tip");
    expect(tip()).toBe("MIDI 鍵盤の音を消す");
    await act(async () => mute.click());
    expect(mute.getAttribute("aria-pressed")).toBe("true");
    expect(mute.getAttribute("data-muted")).toBe("true");
    expect(mute.getAttribute("aria-label")).toBe("MIDI 鍵盤の音を消す");
    expect(mute.querySelector(".lv-volume-mute-slash")).not.toBeNull();
    expect(tip()).toBe("MIDI 鍵盤の音を出す");
    expect(window.localStorage.getItem("loop-vault:midi-monitor-muted:v2")).toBe('{"version":1,"muted":true}');
    // V433 FIX1: the value is carried over from the old key, which is kept in step for its readers.
    expect(window.localStorage.getItem("loop-vault:midi-monitor-muted:v1")).toBe('{"version":1,"muted":true}');
    await act(async () => mute.click());
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    expect(mute.querySelector(".lv-volume-mute-slash")).toBeNull();
    expect(tip()).toBe("MIDI 鍵盤の音を消す");
    await act(async () => root.unmount());
  });

  it("V433 FIX1 §4: the app's icon mutes only the app, and a knob moved while muted unmutes it", async () => {
    const onAppVolumeChange = vi.fn();
    const onMidiKeyboardVolumeChange = vi.fn();
    const { container, root } = await renderShell({ appVolume: 72, onAppVolumeChange, onMidiKeyboardVolumeChange });
    const mute = container.querySelector<HTMLButtonElement>('[data-testid="app-volume-mute"]')!;
    const group = container.querySelector<HTMLElement>('[data-bus="app"]')!;
    const knob = container.querySelector<HTMLElement>('[data-bus="app"] [role="slider"]')!;
    expect(mute.getAttribute("aria-label")).toBe("アプリの音を消す");
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector("[data-volume-mute-tooltip='app']")?.getAttribute("data-tip")).toBe("アプリの音を消す");

    await act(async () => mute.click());
    expect(mute.getAttribute("aria-pressed")).toBe("true");
    expect(group.getAttribute("data-muted")).toBe("true");
    // The knob's value is kept while muted.
    expect(knob.getAttribute("aria-valuenow")).toBe("72");
    expect(container.querySelector("[data-volume-mute-tooltip='app']")?.getAttribute("data-tip")).toBe("アプリの音を出す");
    expect(window.localStorage.getItem("loop-vault:app-muted:v1")).toBe('{"version":1,"muted":true}');

    // Moving the knob while muted clears the mute and applies the chosen value.
    await act(async () => {
      knob.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowUp" }));
    });
    expect(onAppVolumeChange).toHaveBeenLastCalledWith(74);
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    expect(group.getAttribute("data-muted")).toBeNull();
    expect(window.localStorage.getItem("loop-vault:app-muted:v1")).toBe('{"version":1,"muted":false}');
    expect(onMidiKeyboardVolumeChange).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  it("V433 FIX1 §4: shows the app and MIDI keyboard groups, with the meter only in the app's group", async () => {
    const onAppVolumeChange = vi.fn();
    const onMidiKeyboardVolumeChange = vi.fn();
    const { container, root } = await renderShell({
      appVolume: 72,
      onAppVolumeChange,
      midiKeyboardVolume: 64,
      onMidiKeyboardVolumeChange,
    });
    const actions = container.querySelector("[data-global-actions]")!;
    expect([...actions.children].map((child) => child.classList.contains("lv-midi-anchor") ? "midi"
      : child.getAttribute("aria-label") === "試聴音色" ? "sound"
        : child.getAttribute("data-testid") === "global-bpm" ? "bpm"
        : child.getAttribute("data-testid") === "global-metronome" ? "metronome"
          : child.getAttribute("data-bus") === "app" ? "app-volume"
            : child.getAttribute("data-bus") === "midi" ? "midi-volume"
              : child.getAttribute("data-save-status") ? "save" : "?")).toEqual(
      ["midi", "sound", "bpm", "metronome", "app-volume", "midi-volume", "save"],
    );
    expect(container.querySelector("[data-volume-trigger]")).toBeNull();

    const appGroup = container.querySelector<HTMLElement>('[role="group"][aria-label="アプリの音"]')!;
    const midiGroup = container.querySelector<HTMLElement>('[role="group"][aria-label="MIDI 鍵盤の音"]')!;
    expect(appGroup.getAttribute("data-bus")).toBe("app");
    expect(midiGroup.getAttribute("data-bus")).toBe("midi");
    expect(appGroup.classList.contains("lv-volume-group")).toBe(true);
    expect(midiGroup.classList.contains("lv-volume-group")).toBe(true);
    // The same frame parts in both groups: the mute icon button and the knob.
    for (const group of [appGroup, midiGroup]) {
      expect(group.querySelector(".lv-volume-mute")).not.toBeNull();
      expect(group.querySelector('[role="slider"]')).not.toBeNull();
    }
    // The existing level meter stays in the app's group only.
    expect(appGroup.querySelector("[data-playback-level-meter]")).not.toBeNull();
    expect(midiGroup.querySelector("[data-playback-level-meter]")).toBeNull();

    const appKnob = appGroup.querySelector<HTMLElement>('[role="slider"]')!;
    const midiKnob = midiGroup.querySelector<HTMLElement>('[role="slider"]')!;
    expect(appKnob.getAttribute("aria-label")).toBe("アプリの音の音量");
    expect(midiKnob.getAttribute("aria-label")).toBe("MIDI 鍵盤の音の音量");
    expect(appKnob.getAttribute("aria-valuenow")).toBe("72");
    expect(midiKnob.getAttribute("aria-valuenow")).toBe("64");
    expect(appKnob.querySelector("[data-volume-tooltip]")?.getAttribute("data-tip")).toBe("アプリの音 72%");
    expect(midiKnob.querySelector("[data-volume-tooltip]")?.getAttribute("data-tip")).toBe("MIDI 鍵盤の音 64%");
    await act(async () => root.unmount());
  });

  it("V433 FIX1 §3/§4: each knob is dragged, wheeled, reset and keyed on its own bus", async () => {
    const onAppVolumeChange = vi.fn();
    const onMidiKeyboardVolumeChange = vi.fn();
    const { container, root } = await renderShell({
      appVolume: 72,
      onAppVolumeChange,
      midiKeyboardVolume: 64,
      onMidiKeyboardVolumeChange,
    });
    const knob = container.querySelector<HTMLElement>('[data-bus="app"] [role="slider"]')!;
    const midiKnob = container.querySelector<HTMLElement>('[data-bus="midi"] [role="slider"]')!;
    const fire = async (target: HTMLElement, event: Event) => { await act(async () => { target.dispatchEvent(event); }); };
    const last = () => onAppVolumeChange.mock.lastCall?.[0];
    const lastMidi = () => onMidiKeyboardVolumeChange.mock.lastCall?.[0];

    // Up is louder: 150px covers the whole range, so 15px is 10%.
    const pointer = (type: string, clientY: number, buttons: number) =>
      new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "mouse", buttons, clientY });
    await fire(knob, pointer("pointerdown", 100, 1));
    await fire(knob, pointer("pointermove", 85, 1));
    expect(last()).toBe(82);
    await fire(knob, pointer("pointermove", -200, 1));
    expect(last()).toBe(100);
    await fire(knob, pointer("pointerup", -200, 0));
    onAppVolumeChange.mockClear();
    await fire(knob, pointer("pointermove", 300, 0));
    expect(onAppVolumeChange).not.toHaveBeenCalled();

    await fire(knob, new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    expect(last()).toBe(74);
    await fire(knob, new WheelEvent("wheel", { bubbles: true, deltaY: 100, shiftKey: true }));
    expect(last()).toBe(71);
    await fire(knob, new MouseEvent("dblclick", { bubbles: true }));
    expect(last()).toBe(100);
    for (const [key, expected] of [["ArrowUp", 74], ["ArrowDown", 70], ["PageUp", 82], ["PageDown", 62], ["Home", 0], ["End", 100]] as const) {
      await fire(knob, new KeyboardEvent("keydown", { bubbles: true, key }));
      expect(last(), key).toBe(expected);
    }

    // The MIDI keyboard's knob is its own control: the app's value never moves with it.
    await fire(midiKnob, new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    expect(lastMidi()).toBe(66);
    expect(last()).toBe(100);
    await fire(midiKnob, new KeyboardEvent("keydown", { bubbles: true, key: "End" }));
    expect(lastMidi()).toBe(100);
    await act(async () => root.unmount());
  });

  it("keeps the level meter mounted as the immediate global stop action", async () => {
    let callbacks: PreviewLifecycleCallbacks | undefined;
    const driver: PlaybackAudioDriver = {
      playChord: vi.fn(async (_chord, _sound, nextCallbacks) => {
        callbacks = nextCallbacks;
      }),
      playTimeline: vi.fn(async () => undefined),
      stop: vi.fn(),
    };
    const controller = createPlaybackController(driver);
    const { container, root } = await renderShell({ controller });
    await act(async () => controller.play(
      { kind: "detail", id: "idea:one:block:one" },
      { type: "chord", chord: { root: 0, quality: "maj", tensions: [], label: "C" } },
    ));
    await act(async () => callbacks?.onStarted?.());
    const stopButton = container.querySelector<HTMLButtonElement>("[data-playback-level-meter]");
    expect(stopButton?.closest(".lv-volume-group")).not.toBeNull();
    expect(stopButton?.getAttribute("aria-label")).toBe("再生中の音を停止");
    expect(stopButton?.disabled).toBe(false);
    await act(async () => stopButton?.click());
    expect(controller.getState()).toEqual({ status: "idle" });
    expect(stopButton?.disabled).toBe(true);
    await act(async () => root.unmount());
  });

  it("shows the shared MIDI state on the button, opens the compact panel on click, and the panel footer reaches the detailed settings", async () => {
    vi.spyOn(connectionController, "refreshDevices").mockResolvedValue();
    const openLiveMidi = vi.fn();
    const openMidiSettings = vi.fn();
    const { container, root } = await renderShell({ openLiveMidi, openMidiSettings });
    const chip = container.querySelector<HTMLButtonElement>("[data-midi-kind]");
    expect(chip?.dataset.midiKind).toBe("off");
    expect(chip?.textContent).toBe("MIDI に接続");
    expect(chip?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(chip?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => chip?.click());
    expect(container.querySelector("[data-testid='midi-panel']")).not.toBeNull();
    expect(chip?.getAttribute("aria-expanded")).toBe("true");
    expect(openLiveMidi).not.toHaveBeenCalled();
    // V411-01 §2-1: the Live MIDI link is gone; the footer button opens the detailed settings.
    expect(container.querySelector(".lv-midi-panel-links")).toBeNull();
    const footer = container.querySelector<HTMLButtonElement>(".lv-midi-panel-footer button");
    expect(footer?.textContent).toContain("詳しい設定");
    await act(async () => footer?.click());
    expect(openMidiSettings).not.toHaveBeenCalled();
    const allSettings = container.querySelector<HTMLButtonElement>(".lv-midi-panel-footer button");
    expect(allSettings?.textContent).toBe("すべてのMIDI設定を開く");
    await act(async () => allSettings?.click());
    expect(openMidiSettings).toHaveBeenCalledOnce();
    expect(chip?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[data-testid='midi-panel']:not([inert])")).toBeNull();
    // Live MIDI is still reachable from the sidebar.
    await act(async () => container.querySelector<HTMLButtonElement>('[data-nav="live-midi"]')?.click());
    expect(openLiveMidi).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
    vi.restoreAllMocks();
  });

  it("keeps one bounded frame: navigation in the title bar, then a column with transport and content", async () => {
    const { container, root } = await renderShell();
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toContain("lv-app-frame");
    expect(frame.children[0].hasAttribute("data-titlebar")).toBe(true);
    const body = frame.children[1] as HTMLElement;
    expect(body.className).toContain("lv-app-body");
    expect(frame.children[0].querySelector("nav.lv-top-nav")).not.toBeNull();
    expect(body.querySelector("nav.lv-top-nav")).toBeNull();
    expect(body.querySelector(":scope > .lv-app-column > header.lv-app-header")).not.toBeNull();
    expect(body.querySelector(":scope > .lv-app-column > #test-content")).not.toBeNull();
    await act(async () => root.unmount());

    const standard = await renderShell({ standardTitleBar: true });
    expect(standard.container.querySelector("[data-titlebar]")).toBeNull();
    expect(standard.container.querySelectorAll(".lv-native-navigation .lv-top-nav")).toHaveLength(1);
    expect(standard.container.querySelectorAll("[data-titlebar-search]")).toHaveLength(1);
    await act(async () => standard.root.unmount());
  });

  it("opens search from the navigation button and from Ctrl+K", async () => {
    const onSearch = vi.fn();
    const { container, root } = await renderShell({ onSearch });
    await act(async () => container.querySelector<HTMLButtonElement>("[data-titlebar-search]")?.click());
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })); });
    expect(onSearch).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
  });
});


it("shows the shared MIDI facts: searching, error and the connected device name",async()=>{
 const initial=defaultLiveMidiStore.getState();const intent=connectionController.state.getState().intent;
 connectionController.state.setState({intent:"on"});defaultLiveMidiStore.setState({initializing:true,status:"idle"});
 const {container,root}=await renderShell();const chip=container.querySelector<HTMLButtonElement>("[data-midi-kind]");
 expect(chip?.textContent).toBe("MIDI を探しています");expect(chip?.dataset.midiKind).toBe("searching");
 await act(async()=>defaultLiveMidiStore.setState({initializing:false,active:true,status:"error"}));expect(chip?.textContent).toBe("MIDI エラー");
 await act(async()=>defaultLiveMidiStore.setState({status:"connected",selected:{backendId:"synthetic",name:"合成入力",index:0}}));expect(chip?.textContent).toBe("合成入力");
 await act(async()=>connectionController.state.setState({intent:"off"}));expect(chip?.dataset.midiKind).toBe("off");
 await act(async()=>root.unmount());defaultLiveMidiStore.setState(initial);connectionController.state.setState({intent});
});

describe("AppShell (P23-02)", () => {
  it("shows the Vault count beside Vault only when it is given and above zero, without renaming the button", async () => {
    const counted = await renderShell({ vaultCount: 7 });
    const vault = counted.container.querySelector<HTMLButtonElement>('[data-nav="vault"]')!;
    const count = counted.container.querySelector<HTMLElement>('[data-testid="nav-vault-count"]');
    expect(count?.textContent).toBe("7");
    expect(count?.getAttribute("aria-hidden")).toBe("true");
    expect(vault.contains(count)).toBe(true);
    await act(async () => counted.root.unmount());

    for (const vaultCount of [undefined, 0]) {
      const { container, root } = await renderShell({ vaultCount });
      expect(container.querySelector('[data-testid="nav-vault-count"]')).toBeNull();
      await act(async () => root.unmount());
    }
  });
});

// V432-1 U5 (author's decision): each screen names what it is for, in a small line above its title.
it("puts the screen's small line above its title only when one is given", async () => {
  const kicked = await renderShell({ pageKicker: "コード進行をためる" });
  const name = kicked.container.querySelector<HTMLElement>(".lv-app-header-leading > .lv-app-header-name")!;
  expect([...name.children].map((child) => child.className)).toEqual(["lv-kicker lv-app-header-kicker", "lv-app-header-title"]);
  expect(name.children[0].textContent).toBe("コード進行をためる");
  await act(async () => kicked.root.unmount());
  const plain = await renderShell();
  expect(plain.container.querySelector(".lv-app-header-kicker")).toBeNull();
  expect(plain.container.querySelector(".lv-app-header-leading > .lv-app-header-title")).not.toBeNull();
  await act(async () => plain.root.unmount());
});
