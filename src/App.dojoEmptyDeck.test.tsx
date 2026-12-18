// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";
import { BrowserMemoryVaultStorage } from "./storage/browserMemoryVaultStorage";
import { defaultVaultStore } from "./store/defaultVaultStore";
import { RegisteredSoundsList } from "./views/chord-dojo/RegisteredSoundsList";

// The actual App and router run; JSDOM has no Web Audio backend for the volume buses.
vi.mock("./hooks/useAudioVolumes", () => ({
  useAudioVolumes: () => ({
    masterVolume: 100,
    midiKeyboardVolume: 100,
    changeMasterVolume: vi.fn(),
    changeMidiKeyboardVolume: vi.fn(),
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Scroll management is present in App and Dojo but not implemented by JSDOM.
Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });

let root: Root | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  if (root) await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.clear();
});

it.each([
  { entry: "home-saved", empty: ".dojo-saved-empty", message: "自分の進行はまだありません。" },
  // v5.1: 登録した音 left the home; it opens from 自分の進行 (also when there is no progression).
  { entry: "home-saved", via: '[data-testid="saved-open-registered"]', empty: ".dojo-registered-empty", message: "登録した音はまだありません。" },
])("opens the real empty Deck from Dojo $entry $via without saving practice or seeding Deck", async ({ entry, via, empty, message }: { entry: string; via?: string; empty: string; message: string }) => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<App />));

  const press = async (button: HTMLButtonElement | null | undefined) => {
    expect(button).toBeInstanceOf(HTMLButtonElement);
    await act(async () => button?.click());
  };
  await press(host.querySelector<HTMLButtonElement>('[data-nav="chord-dojo"]'));
  const entryButton = await vi.waitFor(() => {
    const button = host.querySelector<HTMLButtonElement>(`[data-testid="${entry}"] .dojo-card-primary`);
    expect(button).not.toBeNull();
    return button;
  });
  // The app can write its normal startup state before this point. Watch only the navigation.
  const storageWrite = vi.spyOn(Storage.prototype, "setItem");
  const vaultWrite = vi.spyOn(BrowserMemoryVaultStorage.prototype, "writeText");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  const clear = vi.spyOn(Storage.prototype, "clear");
  const before = defaultVaultStore.getState().ideas;
  expect(before).toHaveLength(0);
  await press(entryButton);
  if (via) await press(host.querySelector<HTMLButtonElement>(via));
  const action = host.querySelector<HTMLButtonElement>(`${empty} button`);
  expect(action?.textContent).toBe("Deck を開く");
  expect(host.querySelector(empty)?.textContent).toContain(message);
  expect(action?.type).toBe("button");
  action?.focus();
  expect(document.activeElement).toBe(action);
  await press(action);

  expect(host.querySelector('[data-nav="vault"]')?.getAttribute("aria-current")).toBe("page");
  expect(host.querySelector("#vault-search")).not.toBeNull();
  expect(host.querySelector('.lv-vault [data-testid="first-capture-guide"]')).not.toBeNull();
  expect(host.querySelector(empty)).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector("#main-content")));
  expect(defaultVaultStore.getState().ideas).toBe(before);
  expect(vaultWrite).not.toHaveBeenCalled();
  // Deck itself remembers these existing UI preferences; expect no other writes.
  const viewPreferences = new Set(["loop-vault:vault-folders-open:v1", "loop-vault.vault-library:v1"]);
  expect(storageWrite.mock.calls.filter(([key]) => !viewPreferences.has(key))).toEqual([]);
  expect(remove).not.toHaveBeenCalled();
  expect(clear).not.toHaveBeenCalled();
});

it("keeps the Deck action hidden when registered sounds exist but the search finds none", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onOpenDeck = vi.fn();
  const rows = [{ id: "c-maj7", label: "Cmaj7", notes: [60, 64, 67, 71], status: "まだ" }];
  const render = (query: string) => root?.render(
    <RegisteredSoundsList rows={rows} state={{ query, page: 0 }} onChange={vi.fn()} onPractice={vi.fn()}
      themeSources={new Map()} themeBusy={false} onTheme={vi.fn()} onOpenDeck={onOpenDeck} />,
  );
  await act(async () => render(""));
  expect(host.querySelector('[data-testid="registered-results"]')?.textContent).toContain("Cmaj7");
  await act(async () => render("F#7"));
  expect(host.querySelector('[role="status"]')?.textContent).toBe("検索条件に合う音はありません。");
  expect(host.querySelector('[data-testid="registered-results"]')).toBeNull();
  expect(host.textContent).not.toContain("Deck を開く");
  expect(onOpenDeck).not.toHaveBeenCalled();
});
