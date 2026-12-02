// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appCopy } from "../i18n";
import { createLiveMidiStore, type LiveMidiServicePort } from "../liveMidi/liveMidiStore";
import type { LiveMidiDevice } from "../liveMidi/types";
import { SettingsView } from "./SettingsView";

const midiDevice: LiveMidiDevice = { backendId: "roland", name: "Roland Digital Piano", index: 2 };

const mocks = vi.hoisted(() => ({
  openFileDialog: vi.fn(),
  saveFileDialog: vi.fn(),
  appDataDir: vi.fn(async () => "C:/LoopVault/"),
  revealItemInDir: vi.fn(async () => undefined),
}));

vi.mock("@tauri-apps/api/path", () => ({ appDataDir: mocks.appDataDir }));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mocks.openFileDialog,
  save: mocks.saveFileDialog,
}));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: mocks.revealItemInDir }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("SettingsView sections", () => {
  it("is a screen with four sections and no developer section", async () => {
    const mounted = await renderSettings();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // V410-01: 表示 / MIDI 入力 / データ / このアプリについて.
    const headings = [...screen().querySelectorAll("h2")].map((heading) => heading.textContent);
    expect(headings).toEqual(["表示", "MIDI 入力", "データ", "このアプリについて"]);
    const sectionNav = screen().querySelector('nav[aria-label="設定の欄"]')!;
    expect([...sectionNav.querySelectorAll("button")].map((button) => button.textContent))
      .toEqual(["表示", "MIDI 入力", "データ", "このアプリについて"]);
    for (const id of ["settings-general", "settings-audio-midi", "settings-live-midi", "settings-data", "settings-about"]) {
      expect(screen().querySelector(`#${id}`)).not.toBeNull();
    }
    expect(screen().querySelector("#settings-developer")).toBeNull();
    expect(screen().querySelector("#settings-analysis-content")).toBeNull();
    // The old AI block is gone; the key removal only appears when a key is really registered.
    expect(screen().querySelector("#settings-ai")).toBeNull();
    expect(screen().querySelector("[data-testid='stored-api-key-removal']")).toBeNull();
    await mounted.unmount();
  });

  it("keeps the section texts and the piano sample attribution in the data section", async () => {
    const mounted = await renderSettings({ copy: appCopy.ja });
    const text = screen()?.textContent;
    // P23-26 S1 (B): the first section is 表示 now, and このアプリについて has its own section.
    expect(text).toContain("表示");
    expect(text).toContain("このアプリについて");
    expect(text).toContain(appCopy.ja.settingsUi.data);
    expect(text).not.toMatch(/Build commit|Backup \/ Restore|Pre-Analysis|Export|Import|Accuracy First\b(?!）)/);
    expect(screen()?.querySelector("#settings-about [data-testid='piano-sample-attribution']")?.textContent)
      .toContain("Salamander Grand Piano V3 by Alexander Holm");
    await mounted.unmount();
  });

  it("selects and tests the default MIDI input from settings", async () => {
    const midi = settingsMidiStore();
    const mounted = await renderSettings({ liveMidiStore: midi.store });
    const select = document.querySelector<HTMLSelectElement>("#settings-live-midi-device");

    await changeSelect(select, midiDevice.backendId);
    expect(midi.saved).toHaveBeenCalledWith(expect.objectContaining({
      preferredInput: { backendId: "roland", name: "Roland Digital Piano", previousIndex: 2 },
    }));
    expect(midi.start).not.toHaveBeenCalled();

    await clickButton(appCopy.ja.settingsUi.liveMidiTest, screen());
    expect(midi.start).toHaveBeenCalledWith(midiDevice);
    expect(midi.stop).toHaveBeenCalled();
    expect(screen()?.textContent).toContain(appCopy.ja.settingsUi.liveMidiTestSucceeded);
    await mounted.unmount();
  });

  it("keeps general setting callbacks connected", async () => {
    const setShowRomanNumerals = vi.fn();
    const mounted = await renderSettings({ setShowRomanNumerals });

    expect(document.querySelector("#settings-language")).toBeNull();
    // P23-26 S4 (B): the checkbox is the shared switch now, with the same effect.
    const degreeToggle = screen().querySelector<HTMLButtonElement>("[data-testid='settings-show-degrees']");
    expect(degreeToggle?.getAttribute("role")).toBe("switch");
    expect(degreeToggle?.getAttribute("aria-checked")).toBe("true");
    await click(degreeToggle);

    expect(document.querySelector("#settings-monthly-goal")).toBeNull();
    expect(setShowRomanNumerals).toHaveBeenCalledWith(false);
    await mounted.unmount();
  });

  it("shows the build identity inside this app section without the old rollback state", async () => {
    const mounted = await renderSettings();
    const buildInfo = document.querySelector("[data-testid='loop-vault-build-info']");
    expect(buildInfo?.closest("#settings-about")).not.toBeNull();

    expect(buildInfo?.textContent).toContain("アプリ版:");
    expect(buildInfo?.textContent).toContain("ビルドのコミット:");
    expect(buildInfo?.textContent).toContain("ビルド日時:");
    // V410-01: the pre-analysis rollback switch is gone with the developer section.
    expect(buildInfo?.textContent).not.toContain("解析前のパート選択");
    expect(screen().querySelector("#settings-developer")).toBeNull();

    await mounted.unmount();
  });

  it("shows only the latest five backups until all are requested", async () => {
    const backups = Array.from({ length: 6 }, (_, index) => ({
      name: `data-backup-${index + 1}.json`,
      path: `C:/LoopVault/data-backup-${index + 1}.json`,
      createdAt: `2026-07-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
    }));
    const mounted = await renderSettings({ backups });

    expect(screen()?.textContent).not.toContain("data-backup-6.json");
    await clickButton(appCopy.ja.settingsUi.showAll, screen());
    expect(screen()?.textContent).toContain("data-backup-6.json");
    await clickButton(appCopy.ja.settingsUi.showLatestFive, screen());
    expect(screen()?.textContent).not.toContain("data-backup-6.json");
    await mounted.unmount();
  });
});

describe("SettingsView confirmations", () => {
  it("shows import progress and ignores a second click while the file dialog is open", async () => {
    let finishDialog: ((value: null) => void) | undefined;
    mocks.openFileDialog.mockImplementation(() => new Promise<null>((resolve) => {
      finishDialog = resolve;
    }));
    const mounted = await renderSettings();
    const importButton = findButton(appCopy.ja.settingsUi.importButton, screen())!;

    await act(async () => {
      importButton.click();
      importButton.click();
      await Promise.resolve();
    });

    expect(mocks.openFileDialog).toHaveBeenCalledOnce();
    expect(importButton.disabled).toBe(true);
    expect(importButton.getAttribute("aria-busy")).toBe("true");
    expect(importButton.textContent).toContain(appCopy.ja.settingsUi.processing);
    expect(screen()?.querySelector('[role="status"]')?.textContent)
      .toBe(appCopy.ja.settingsUi.processing);

    await act(async () => {
      finishDialog?.(null);
      await Promise.resolve();
    });
    expect(importButton.disabled).toBe(false);
    await mounted.unmount();
  });

  it("does not replace the Vault until the shared confirmation is accepted", async () => {
    mocks.openFileDialog.mockResolvedValue("C:/backup.json");
    const importVault = vi.fn(async () => true);
    const mounted = await renderSettings({ importVault });
    const importMode = [...document.querySelectorAll<HTMLSelectElement>("select")]
      .find((select) => [...select.options].some((option) => option.value === "replace"));
    await changeSelect(importMode, "replace");

    await clickButton(appCopy.ja.settingsUi.importButton);
    expect(importVault).not.toHaveBeenCalled();
    expect(confirmDialog()?.textContent).toContain(appCopy.ja.settingsUi.replaceTitle);

    await clickButton(appCopy.ja.settingsUi.replaceConfirm, confirmDialog());
    expect(importVault).toHaveBeenCalledWith("C:/backup.json", "replace");
    await mounted.unmount();
  });

  it("confirms backup restore", async () => {
    const restoreBackup = vi.fn(async () => undefined);
    const refreshBackups = vi.fn(async () => undefined);
    const mounted = await renderSettings({ restoreBackup, refreshBackups });

    await clickButton(appCopy.ja.settingsUi.restore, screen());
    expect(restoreBackup).not.toHaveBeenCalled();
    await clickButton(appCopy.ja.settingsUi.restore, confirmDialog());
    expect(restoreBackup).toHaveBeenCalledWith("data-backup.json");
    expect(refreshBackups).toHaveBeenCalled();
    await mounted.unmount();
  });

  it("runs an async confirmation only once for consecutive clicks in one React batch", async () => {
    let finishRestore: (() => void) | undefined;
    const restoreBackup = vi.fn(() => new Promise<void>((resolve) => {
      finishRestore = resolve;
    }));
    const mounted = await renderSettings({ restoreBackup });

    await clickButton(appCopy.ja.settingsUi.restore, screen());
    const confirmButton = findButton(appCopy.ja.settingsUi.restore, confirmDialog());
    await act(async () => {
      confirmButton?.click();
      confirmButton?.click();
    });

    expect(restoreBackup).toHaveBeenCalledTimes(1);
    await act(async () => finishRestore?.());
    await mounted.unmount();
  });
});

async function renderSettings(overrides: Partial<React.ComponentProps<typeof SettingsView>> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const midi = settingsMidiStore();
  await act(async () => {
    root.render(
      <SettingsView
        showRomanNumerals
        ideas={[]}
        backups={[{ name: "data-backup.json", path: "C:/LoopVault/data-backup.json", createdAt: "2026-07-15T00:00:00.000Z" }]}
        setShowRomanNumerals={vi.fn()}
        refreshBackups={vi.fn(async () => undefined)}
        restoreBackup={vi.fn(async () => undefined)}
        exportVault={vi.fn(async () => true)}
        importVault={vi.fn(async () => true)}
        setToast={vi.fn()}
        copy={appCopy.ja}
        liveMidiStore={midi.store}
        {...overrides}
      />,
    );
    await Promise.resolve();
  });
  return {
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function settingsMidiStore() {
  const start = vi.fn(async () => true);
  const stop = vi.fn(async () => undefined);
  const saved = vi.fn();
  const service: LiveMidiServicePort = {
    getSnapshot: () => ({ devices: [midiDevice], status: "idle" }),
    subscribe: () => () => undefined,
    subscribeBatches: () => () => undefined,
    refreshDevices: vi.fn(async () => [midiDevice]),
    start,
    stop,
  };
  return {
    store: createLiveMidiStore({ service, loadPreferences: () => ({}), savePreferences: saved }),
    start,
    stop,
    saved,
  };
}

function screen() {
  return document.querySelector<HTMLElement>("[data-testid='settings-view']")!;
}

function confirmDialog() {
  return document.querySelector<HTMLElement>('[role="dialog"]')!;
}

function findButton(label: string, scope: ParentNode = document) {
  return [...scope.querySelectorAll<HTMLButtonElement>("button")]
    .find((candidate) => candidate.textContent?.includes(label));
}

async function clickButton(label: string, scope: ParentNode = document) {
  const button = findButton(label, scope);
  expect(button).toBeDefined();
  await click(button);
}

async function click(element: HTMLElement | undefined | null) {
  expect(element).toBeDefined();
  await act(async () => element?.click());
}

async function changeSelect(select: HTMLSelectElement | undefined | null, value: string) {
  expect(select).toBeDefined();
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(select, value);
    select?.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
