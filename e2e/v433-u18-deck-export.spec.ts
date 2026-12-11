import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

/**
 * V433 U18: the Deck's 「書き出す」. The p104=vault fixture holds two folders (制作中の曲 A, 練習用 B) and two
 * progressions outside every folder, all synthetic. The system dialog and the Rust write are replaced by a fake
 * `__TAURI_INTERNALS__.invoke`, so the test can read the files the screen asked for.
 */

interface BundleFile {
  relativePath: string;
  contents: string;
  encoding: "utf8" | "base64";
}

interface CapturedCall {
  command: string;
  args?: Record<string, unknown>;
}

interface ExportMockState {
  calls: CapturedCall[];
  parentDir: string;
  folderPath: string;
}

interface ProgressionsDocument {
  format: string;
  version: number;
  exportedAt: string;
  app: { name: string; version: string };
  progressions: Array<{
    id: string;
    name: string;
    folder: string | null;
    favorite: boolean;
    key: string | null;
    bpm: number | null;
    timeSignature: string | null;
    lengthBars: number | null;
    line: string;
    midiFile: string | null;
    midiSkippedReason?: string;
    tags: string[];
    chords: Array<{
      bar: number;
      beat: number;
      startBeat: number;
      durationBeats: number;
      label: string;
      root: number;
      rootName: string;
      quality: string;
      tensions: string[];
      omissions: string[];
      altered: boolean;
      bass: number | null;
      bassName: string | null;
      degree: string | null;
      pitchClasses: number[];
      voicing: number[] | null;
      voicingSource: string | null;
    }>;
  }>;
}

const PARENT_DIR = "D:\\lv-u18-e2e";
const EXPORT_FOLDER = `${PARENT_DIR}\\HarmoDeck 書き出し 2026-12-10 1200`;

const exportButton = (page: Page) => page.getByTestId("vault-export");
const folderRow = (page: Page, name: string) => page.locator(".lv-folder-row").filter({ hasText: name });

async function openDeckFixture(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page, "?p104=vault");
  // The fixture's folder rows are on the Deck's list, not on Home.
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-folder-row")).toHaveCount(2);
}

async function installTauriMock(page: Page) {
  await page.evaluate(({ parentDir, folderPath }) => {
    type MockWindow = Window & {
      __u18Export?: ExportMockState;
      __TAURI_INTERNALS__?: {
        invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
      };
    };
    const target = window as MockWindow;
    target.__u18Export = { calls: [], parentDir, folderPath };
    target.__TAURI_INTERNALS__ = {
      async invoke(command, args) {
        target.__u18Export?.calls.push({ command, ...(args === undefined ? {} : { args }) });
        if (command === "plugin:dialog|open") return target.__u18Export!.parentDir;
        if (command === "export_progression_bundle") {
          const files = (args?.files ?? []) as BundleFile[];
          const totalBytes = files.reduce((sum, file) => sum + (file.encoding === "base64"
            ? Math.floor(file.contents.length * 3 / 4)
            : new TextEncoder().encode(file.contents).length), 0);
          return { folderPath: target.__u18Export!.folderPath, fileCount: files.length, totalBytes };
        }
        if (command === "plugin:opener|open_path") return undefined;
        if (command === "open_last_export_folder") return undefined;
        throw new Error(`Unexpected Tauri command: ${command}`);
      },
    };
  }, { parentDir: PARENT_DIR, folderPath: EXPORT_FOLDER });
}

async function exportMock(page: Page): Promise<ExportMockState> {
  return page.evaluate(() => (window as Window & { __u18Export?: ExportMockState }).__u18Export!);
}

function writeCalls(state: ExportMockState): CapturedCall[] {
  return state.calls.filter((call) => call.command === "export_progression_bundle");
}

function bundleFiles(call: CapturedCall): BundleFile[] {
  return (call.args as { files: BundleFile[] }).files;
}

function documentOf(files: BundleFile[]): ProgressionsDocument {
  return JSON.parse(files[0]!.contents) as ProgressionsDocument;
}

test("U18 puts a symbol-only export button at the toolbar's right end and its tip counts the shown rows", async ({ page }) => {
  await openDeckFixture(page);
  await installTauriMock(page);
  const button = exportButton(page);

  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute("aria-label", "書き出す");
  await expect(button.locator(".lv-tip")).toHaveAttribute("data-tip", "表示中の 7 件を書き出す");

  const geometry = await page.evaluate(() => {
    const toolbar = document.querySelector<HTMLElement>(".lv-vault-toolbar")!;
    const target = document.querySelector<HTMLElement>('[data-testid="vault-export"]')!;
    const newFolder = [...toolbar.querySelectorAll<HTMLElement>("button")]
      .find((item) => (item.textContent ?? "").includes("フォルダ"))!;
    const box = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, height: rect.height };
    };
    return { last: toolbar.lastElementChild === target, target: box(target), newFolder: box(newFolder) };
  });
  expect(geometry.last).toBe(true);
  expect(geometry.target.height).toBe(36);
  expect(geometry.newFolder.height).toBe(36);
  expect(Math.abs(geometry.target.y - geometry.newFolder.y)).toBeLessThanOrEqual(1);
  expect(geometry.target.x).toBeGreaterThan(geometry.newFolder.x);

  await page.locator("#vault-search").fill("夜の");
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  await expect(button.locator(".lv-tip")).toHaveAttribute("data-tip", "表示中の 1 件を書き出す");

  await page.locator("#vault-search").fill("存在しない進行");
  await expect(page.locator(".lv-vault-row")).toHaveCount(0);
  await button.click();
  await expect(page.getByText("書き出す進行がありません")).toBeVisible();
  const state = await exportMock(page);
  expect(state.calls.filter((call) => call.command === "plugin:dialog|open")).toHaveLength(0);
  expect(writeCalls(state)).toHaveLength(0);
});

test("U18 writes the JSON and one MIDI per progression in the Deck's order, then opens the folder", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeckFixture(page);
  await installTauriMock(page);
  await exportButton(page).click();
  await expect(page.getByText("7 件を書き出しました")).toBeVisible();

  const state = await exportMock(page);
  const dialogCall = state.calls.find((call) => call.command === "plugin:dialog|open")!;
  expect(dialogCall.args?.options).toMatchObject({ directory: true, multiple: false });

  const writes = writeCalls(state);
  expect(writes).toHaveLength(1);
  expect((writes[0]!.args as { parentDir: string }).parentDir).toBe(PARENT_DIR);

  const files = bundleFiles(writes[0]!);
  expect(files.map((file) => file.relativePath)).toEqual([
    "harmodeck-progressions.json",
    "midi/制作中の曲 A/夜のスケッチ.mid",
    "midi/制作中の曲 A/サビ前のメロディ.mid",
    "midi/制作中の曲 A/Aメロのループ.mid",
    "midi/練習用 B/転調の練習.mid",
    "midi/練習用 B/ラスト 2 小節.mid",
    "midi/未分類/コード迷子.mid",
    "midi/未分類/朝のスケッチ.mid",
  ]);
  expect(files[0]!.encoding).toBe("utf8");
  expect(files.slice(1).every((file) => file.encoding === "base64")).toBe(true);
  for (const file of files.slice(1)) {
    expect(Buffer.from(file.contents, "base64").subarray(0, 4).toString("latin1"), file.relativePath).toBe("MThd");
  }

  const document = documentOf(files);
  expect(document.format).toBe("harmodeck.progressions");
  expect(document.version).toBe(1);
  expect(document.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  expect(document.app.name).toBe("HarmoDeck");
  expect(document.app.version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(document.progressions.map((entry) => entry.name)).toEqual([
    "夜のスケッチ",
    "サビ前のメロディ",
    "Aメロのループ",
    "転調の練習",
    "ラスト 2 小節",
    "コード迷子",
    "朝のスケッチ",
  ]);
  expect(document.progressions.map((entry) => entry.folder)).toEqual([
    "制作中の曲 A",
    "制作中の曲 A",
    "制作中の曲 A",
    "練習用 B",
    "練習用 B",
    null,
    null,
  ]);
  expect(document.progressions.map((entry) => entry.midiFile)).toEqual(files.slice(1).map((file) => file.relativePath));
  expect(new Set(document.progressions.map((entry) => entry.id)).size).toBe(7);
  for (const entry of document.progressions) expect(entry.id).toMatch(/^10400000-0000-4000-8000-0000000001\d\d$/);

  const first = document.progressions[0]!;
  expect(first).toMatchObject({
    key: "C major",
    bpm: 120,
    timeSignature: "4/4",
    lengthBars: 15,
    favorite: true,
    line: "| C | Am7 | Fmaj7 | G7 | Em7 | Am7 | Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Fmaj7 | G7 |",
  });
  expect(first.tags).toContain("夜");
  expect(first.chords[0]).toMatchObject({
    bar: 1,
    beat: 1,
    startBeat: 0,
    durationBeats: 4,
    label: "C",
    root: 0,
    rootName: "C",
    quality: "maj",
    tensions: [],
    omissions: [],
    altered: false,
    bass: null,
    bassName: null,
    degree: "I",
    pitchClasses: [0, 4, 7],
    voicing: [48, 55, 60, 64],
    voicingSource: "saved",
  });
  expect(document.progressions[6]!.line).toBe("| Dm9 | G13 | Cmaj9 | Cmaj9 |");

  await page.getByRole("button", { name: "開く", exact: true }).click();
  // V433 FIX1: 「開く」 now asks Rust for the folder it remembered; no path comes from the webview.
  await expect.poll(async () => (await exportMock(page)).calls.some((call) => call.command === "open_last_export_folder")).toBe(true);
  const opener = (await exportMock(page)).calls.find((call) => call.command === "open_last_export_folder")!;
  // No path crosses from the webview: the command takes nothing (Tauri hands an empty object along).
  expect(Object.keys(opener.args ?? {})).toHaveLength(0);
});

test("U18 exports one folder from its right-click window — only what the folder shows", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeckFixture(page);
  await installTauriMock(page);
  const folder = folderRow(page, "練習用 B");

  await folder.click({ button: "right" });
  const items = page.getByRole("menuitem");
  const labels = await items.allTextContents();
  expect(labels.indexOf("このフォルダを書き出す")).toBeGreaterThan(labels.findIndex((label) => label.startsWith("名前を変更")));
  expect(labels.indexOf("このフォルダを書き出す")).toBeLessThan(labels.findIndex((label) => label.startsWith("フォルダを削除")));
  await page.getByRole("menuitem", { name: "このフォルダを書き出す" }).click();
  await expect(page.getByText("2 件を書き出しました")).toBeVisible();

  let writes = writeCalls(await exportMock(page));
  expect(writes).toHaveLength(1);
  expect(bundleFiles(writes[0]!).map((file) => file.relativePath)).toEqual([
    "harmodeck-progressions.json",
    "midi/練習用 B/転調の練習.mid",
    "midi/練習用 B/ラスト 2 小節.mid",
  ]);
  expect(documentOf(bundleFiles(writes[0]!)).progressions.map((entry) => entry.name)).toEqual(["転調の練習", "ラスト 2 小節"]);

  // A filter narrows the folder too: only the row the search leaves on screen is written.
  await page.locator("#vault-search").fill("ラスト");
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  await folder.click({ button: "right" });
  await page.getByRole("menuitem", { name: "このフォルダを書き出す" }).click();
  await expect(page.getByText("1 件を書き出しました")).toBeVisible();

  writes = writeCalls(await exportMock(page));
  expect(writes).toHaveLength(2);
  expect(bundleFiles(writes[1]!).map((file) => file.relativePath)).toEqual([
    "harmodeck-progressions.json",
    "midi/練習用 B/ラスト 2 小節.mid",
  ]);
  expect(documentOf(bundleFiles(writes[1]!)).progressions.map((entry) => entry.name)).toEqual(["ラスト 2 小節"]);
});

test("U18 writes the change that was still unsaved when the button was pressed", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeckFixture(page);
  await installTauriMock(page);
  const row = page.locator(".lv-vault-row").filter({ hasText: "朝のスケッチ" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "お気に入りに追加" }).click();
  await expect(row.getByRole("button", { name: "お気に入りから削除" })).toBeVisible();

  await exportButton(page).click();
  await expect(page.getByText("7 件を書き出しました")).toBeVisible();

  const writes = writeCalls(await exportMock(page));
  expect(writes).toHaveLength(1);
  const entry = documentOf(bundleFiles(writes[0]!)).progressions.find((item) => item.name === "朝のスケッチ")!;
  expect(entry.favorite).toBe(true);
});
