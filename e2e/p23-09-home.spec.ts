import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, openApp, chooseTextSetting } from "./helpers/app";

/**
 * P23-09: the Home rebuilt to the adopted mock. Two columns whose bottoms line up at 1440×900 with no vertical scroll,
 * one column on a narrow window, keyboard reach and axe.
 */
async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => undefined))));
}

/** The save toasts sit over the Home's lower rows; close them before measuring. */
async function clearToasts(page: Page) {
  for (let index = 0; index < 12; index += 1) {
    const closes = page.locator(".lv-toast-close");
    if (await closes.count() === 0) return;
    await closes.first().click();
  }
}

async function saveText(page: Page, name: string, text: string, key: string) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await expect(capture).toBeVisible();
  await capture.getByTestId("text-progression-input").fill(text);
  await chooseTextSetting(capture, "text-progression-key", key);
  await capture.getByTestId("text-progression-name").fill(name);
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

const EIGHT: [string, string, string][] = [
  ["夜のループ", "| Bm9 | Bb9 | Gmaj9/A | Em9/B | Dadd9/F# | Gmaj7 | A7sus4 | Bm9 |", "D major"],
  ["王道の 4 小節", "| Fmaj7 | G7 | Em7 | Am7 |", "C major"],
  ["ボサの入り", "| Dmaj9 | B7 | Em9 | A13 |", "D major"],
  ["ジャズの 2-5-1", "| Fm7 | Bb7 | Ebmaj7 | Ebmaj7 |", "Eb major"],
  ["マイナーの循環", "| Am7 | Dm7 | E7 | Am7 |", "A minor"],
  ["明るい循環", "| Cmaj7 | Am7 | Dm7 | G7 |", "C major"],
  ["長いスケッチ", "| C#m7b5 | Dmaj7 | Eadd9 | Bbmaj7 | Cm7 | F7 | Abmaj7 | G7 | C#m7b5 | Dmaj7 | Eadd9 | Bbmaj7 | Cm7 | F7 | Abmaj7 | G7 |", "C major"],
  ["ゆっくり下がる", "| Cmaj7 | Bm7b5 | Bbmaj7 | Am7 |", "C major"],
];

async function homeWithEight(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  for (const [name, text, key] of EIGHT) await saveText(page, name, text, key);
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByTestId("home-today-loop")).toBeVisible();
  await clearToasts(page);
  await page.mouse.move(2, 2);
  await settle(page);
}

const noVerticalScroll = (page: Page) => page.evaluate(() => {
  const main = document.getElementById("main-content")!;
  return main.scrollHeight <= main.clientHeight + 1 && document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1;
});
// The liner's folds (最近入れた進行の詳細, the 棚の詳細 drawer with よく開く) are gone; 「キーで聴く」 on the shelf opens a dialog.
const shelf = (page: Page) => page.locator("[aria-label='レコード棚']");
async function openKeys(page: Page) {
  await shelf(page).getByRole("button", { name: "キーで聴く", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "キーで聴く" })).toBeVisible();
}

test("R6: the vinyl is a large right-hand record above the three visible liner groups at 1440×900", async ({ page }) => {
  test.setTimeout(180_000);
  await homeWithEight(page);
  const hero = page.getByTestId("home-feature");
  const r = (await hero.locator(".lv-home-loop-record").boundingBox())!;
  const t = (await hero.getByRole("heading", { level: 1 }).boundingBox())!;
  const lower = page.getByTestId("home-liner");
  const positions = await lower.locator(":scope > *").evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y };
  }));
  expect(r.width).toBeGreaterThan(290);
  expect(r.x).toBeGreaterThan(t.x + t.width);
  expect(positions).toHaveLength(3);
  expect(positions[0]!.x).toBeLessThan(positions[1]!.x);
  expect(positions[1]!.x).toBeLessThan(positions[2]!.x);
  expect(Math.max(...positions.map(box => box.y)) - Math.min(...positions.map(box => box.y))).toBeLessThanOrEqual(1);
  expect(await noVerticalScroll(page)).toBe(true);
  // Gone from the Home: 最近入れた進行の詳細, よく開く, the 取り込む row, Song Practice 続ける, and 前へ戻す after a shelf choice.
  await expect(page.getByText("最近入れた進行の詳細")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /よく開く/ })).toHaveCount(0);
  await expect(page.locator("section[aria-label='取り込む']")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Song Practice.*続ける/ })).toHaveCount(0);
  await shelf(page).locator("button[data-side]").nth(1).click();
  await expect(shelf(page).locator("button[data-side]").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "前へ戻す" })).toHaveCount(0);
  await openKeys(page);
  await expect(page.getByTestId("home-drawer-keys")).toBeVisible();
  // The key dialog closes on a click outside it, with the shared leaving motion.
  await page.locator("[data-modal-backdrop]").click({ position: { x: 5, y: 5 } });
  await expect(page.getByRole("dialog", { name: "キーで聴く" })).toHaveAttribute("data-presence", "exit");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("R6: the hero remains above the liner, no sideways overflow at four sizes, and axe clean", async ({ page }) => {
  test.setTimeout(180_000);
  await homeWithEight(page);
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const hero = page.getByTestId("home-feature");
    await expect(hero).toBeVisible();
    await expect(hero.getByTestId("home-feature-play")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    const feature = (await hero.boundingBox())!;
    const liner = (await page.getByTestId("home-liner").boundingBox())!;
    expect(liner.y).toBeGreaterThanOrEqual(feature.y + feature.height - 1);
    const result = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = result.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
    expect(blocking, `${width}x${height}: ${JSON.stringify(blocking.map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target.join(" > ")) })), null, 2)}`).toEqual([]);
  }
});

// N3 (the recent rows' 練習 not dimmed) went with the Home's 最近入れた進行 list.

// N2 (the recent row's small chord) went with the 最近入れた進行 list; the 今日のループ chord keeps C7.
test("C7: a 今日のループ chord plays and the Home stays", async ({ page }) => {
  test.setTimeout(180_000);
  await homeWithEight(page);
  await page.getByTestId("home-today-loop").locator("[data-home-loop-chord='0']").click();
  await expect(page.locator('[data-nav="home"]')).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("home-today-loop")).toBeVisible();
});

// The 最近入れた進行 fold and the drawer tabs (よく開く / キーで聴く) are gone: Tab reach has no fold to open, and
// 「キーで聴く」 opens its dialog from the keyboard and Esc closes it.
test("C9: Tab reaches every control of the Home; キーで聴く opens with Enter and closes with Esc", async ({ page }) => {
  test.setTimeout(180_000);
  await homeWithEight(page);
  async function checkHomeTabStops() {
    const total = await page.evaluate(() => {
      const main = document.getElementById("main-content")!;
      const candidates = Array.from(main.querySelectorAll<HTMLElement>("summary,button,[tabindex],a[href],input,select,textarea"));
      const controls = candidates.filter(element => {
        element.removeAttribute("data-p2309-tab");
        if (element.tabIndex < 0 || (element as HTMLButtonElement).disabled) return false;
        // Chromium may expose client rects for a closed details subtree, although its content is never a Tab stop.
        for (let ancestor: HTMLElement | null = element; ancestor && ancestor !== main; ancestor = ancestor.parentElement) {
          if (ancestor.hidden || ancestor.inert) return false;
          if (ancestor instanceof HTMLDetailsElement && !ancestor.open) {
            const summary = Array.from(ancestor.children).find(child => child instanceof HTMLElement && child.tagName === "SUMMARY");
            if (!summary?.contains(element)) return false;
          }
        }
        return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
      });
      controls.forEach((element, index) => element.dataset.p2309Tab = String(index));
      return controls.length;
    });
    expect(total).toBeGreaterThan(30);

    await page.locator("#main-content").focus();
    const reached = new Set<string>();
    for (let step = 0; step < total + 45 && reached.size < total; step += 1) {
      await page.keyboard.press("Tab");
      const mark = await page.evaluate(() => document.activeElement?.getAttribute("data-p2309-tab") ?? null);
      if (mark !== null) reached.add(mark);
    }
    expect(reached.size).toBe(total);
    return total;
  }

  await checkHomeTabStops();

  const keys = shelf(page).getByRole("button", { name: "キーで聴く", exact: true });
  await keys.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "キーで聴く" })).toBeVisible();
  await expect(page.getByTestId("home-drawer-keys")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// I1/I2 (the hover motion of the 取り込む row) went with that row: import is reached from the nav and the shelf's
// ＋取り込む.

// The 3 / 4 最近入れた進行 rows at the 960px line and the drawer's height went with the list and the drawer; the
// no-scroll landing at both sizes stays.
test("V411-01: at 1920×1080 and back at 1440×900 the Home lands without vertical scroll", async ({ page }) => {
  test.setTimeout(180_000);
  await homeWithEight(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await settle(page);
  expect(await noVerticalScroll(page)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page);
  expect(await noVerticalScroll(page)).toBe(true);
});

test("R6: the hero play control and the vinyl share a pause state and highlight the groove", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await saveText(page, "停止の色", "| Cmaj7 | Am7 | Dm7 | G7 |", "C major");
  await page.locator('[data-nav="home"]').click();
  await clearToasts(page);
  const play = page.getByTestId("home-feature-play");
  const vinyl = page.locator(".lv-home-loop-record");
  await play.click();
  await expect(vinyl).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("home-loop-eq")).toBeVisible();
  await vinyl.click();
  await expect(play).toHaveAttribute("aria-pressed", "false");
  const grooves = await page.locator(".lv-home-loop-transport .lv-home-vinyl-groove[data-current]").evaluateAll(paths =>
    paths.map(path => ({ chord: path.getAttribute("data-vinyl-chord"), pitch: Number(path.getAttribute("data-pitch")) })));
  const activeChords = new Set(grooves.map(groove => groove.chord));
  expect(activeChords.size).toBe(1);
  expect(grooves.length).toBeGreaterThanOrEqual(3);
  const expectedPitches = await page.locator(`[data-roll-chord="${grooves[0]!.chord}"] .lv-home-roll-note`).evaluateAll(notes =>
    notes.map(note => Number(note.getAttribute("data-pitch"))));
  expect(grooves.map(groove => groove.pitch).sort((a,b)=>a-b)).toEqual(expectedPitches.sort((a,b)=>a-b));
  await expect(page.getByTestId("home-loop-eq")).toHaveCount(0);
});

// C4 (opening practices fills よく開く) went with よく開く and the shelf drawer.

test("X1/P23-61 §7: at 1024×768 (narrow menu) a practised row is read as its label alone", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openApp(page);
  await saveText(page, "X1 の進行", "| Dm7 | G7 | Cmaj7 |", "C major");
  await page.locator('[data-nav="home"]').click();
  // The 最近入れた進行 row's 練習 is gone; 今日のループ's 弾く opens the same progression in the Voicing Loop.
  await page.getByTestId("home-today-loop").getByRole("button", { name: "Voicing Loop で弾く", exact: true }).click();
  await expect(page.getByTestId("voicing-loop-workspace")).toBeVisible();
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByRole("navigation", { name: "メインメニュー" })).toBeVisible();
  // P23-61 §7: the 今日弾きました dot is gone, so the row is named by its label only.
  await expect(page.getByRole("button", { name: "Voicing Loop", exact: true })).toBeVisible();
  await expect(page.getByTestId("nav-today-dot")).toHaveCount(0);
  await expect(page.locator('[data-nav="chord-dojo"]')).toHaveAttribute("aria-label", "Chord Dojo");
});
