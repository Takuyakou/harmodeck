import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, createSavedProgression, chooseTextSetting } from "./helpers/app";
import { selectedRow, startPracticeFromRow } from "./helpers/voicingLoopPicker";

/**
 * P23-29 C1 (L1, L4, L10) and C5: the 続きから band opens the practice, the chosen progression's main button
 * stays inside the window at 1440x900 and 1280x720 while only the list scrolls, the four sizes have no sideways
 * overflow and no serious/critical axe finding, and the arrows / Enter / Space / Esc follow the rules.
 * The state photos are taken here too (p89-generated/p23-29/, not tracked).
 */

const ROW = "voicing-loop-progression-row";
const MAIN = "voicing-loop-preview-practice";
const LAST_KEY = "loop-vault:voicing-loop-last:v1";
const RECENT_KEY = "loop-vault:voicing-loop-recents:v1";

type Size = readonly [width: number, height: number];

const SIZES: readonly Size[] = [[1440, 900], [1280, 720], [1024, 768], [768, 640]];

const shoot = async (page: Page, name: string) => {
  await waitForScreenSettled(page);
  await page.screenshot({ path: `p89-generated/p23-29/${name}.png` });
};

/** The picker's own last practice (L1) and the recent row, seeded before the app reads them. */
function seed(page: Page, resume: boolean) {
  return page.addInitScript(({ resume, lastKey, recentKey }) => {
    localStorage.setItem(recentKey,
      JSON.stringify({ version: 1, references: [{ ideaId: "public-vl15-c", blockId: "c" }] }));
    if (resume) {
      localStorage.setItem(lastKey, JSON.stringify({ version: 1,
        reference: { ideaId: "public-vl15-c", blockId: "c" }, at: new Date().toISOString() }));
    } else {
      localStorage.removeItem(lastKey);
    }
  }, { resume, lastKey: LAST_KEY, recentKey: RECENT_KEY });
}

/** The shell fades the main screen in; wait for that (and its transitions) so axe and the photos see the final colours. */
async function waitForScreenSettled(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("#main-content");
    return {
      opacity: main ? getComputedStyle(main).opacity : "1",
      running: document.getAnimations().filter((animation) => animation.playState === "running").length,
    };
  }), { timeout: 10_000 }).toEqual({ opacity: "1", running: 0 });
}

/** Opens the synthetic picker (five rows: two favourites, one recent, one plain, one unavailable). */
async function openPicker(page: Page, size: Size | undefined = undefined): Promise<void> {
  if (size) await page.setViewportSize({ width: size[0], height: size[1] });
  await page.goto("/?p527Status=vl15-picker");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId(ROW).first()).toBeVisible();
  await waitForScreenSettled(page);
}

/** Opens the real (empty) app and saves one progression, then shows the picker with that one row. */
async function openRealPicker(page: Page, title: string): Promise<void> {
  await page.goto("/?p528Direct=1");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
  await createSavedProgression(page, title);
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId(ROW)).toHaveCount(1);
  await waitForScreenSettled(page);
}

test("P23-31 C9: the fixture's keyed rows show degrees and role colours; the keyless rows show neither", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, true);
  await openPicker(page, [1440, 900]);
  const rows = await page.evaluate(() => {
    const titleOf = (row: HTMLElement) => row.querySelector<HTMLElement>(".lv-vl-picker-row .min-w-0 p span")?.textContent?.trim() ?? "";
    return [...document.querySelectorAll<HTMLElement>("[data-testid='voicing-loop-progression-row']")].map((row) => ({
      title: titleOf(row),
      chips: [...row.querySelectorAll<HTMLElement>(".lv-vl-row-chord")].map((chip) => ({
        fn: chip.getAttribute("data-fn"),
        degree: chip.querySelector("small")?.textContent ?? "",
      })),
    }));
  });
  const keyed = rows.filter((row) => ["Public favourite loop", "Public second favourite", "Public recent loop"].includes(row.title));
  const keyless = rows.filter((row) => ["Public plain loop", "Public unavailable loop"].includes(row.title));
  expect(keyed).toHaveLength(3);
  expect(keyless).toHaveLength(2);
  for (const row of keyed) {
    expect(row.chips.length, `${row.title}: chips`).toBeGreaterThan(0);
    const withRole = row.chips.filter((chip) => chip.fn !== null);
    expect(withRole.length, `${row.title}: role colours`).toBeGreaterThan(0);
    expect(withRole.every((chip) => ["T", "SD", "SDm", "D"].includes(chip.fn!))).toBe(true);
    // The degree is drawn above each chord the app can place in the key (a chord it cannot place has none).
    expect(row.chips.filter((chip) => chip.degree.trim().length > 0).length, `${row.title}: degrees`).toBeGreaterThan(0);
  }
  for (const row of keyless) {
    expect(row.chips.filter((chip) => chip.fn !== null), `${row.title}: no role colour without a key`).toHaveLength(0);
    expect(row.chips.filter((chip) => chip.degree.trim().length > 0), `${row.title}: no degree without a key`).toHaveLength(0);
  }

  // V2: the right column's chord card carries the role's colour as a 2px line at its top.
  const first = page.getByTestId("voicing-loop-preview-chord").first();
  const role = await first.getAttribute("data-fn");
  expect(role).toBeTruthy();
  const painted = await page.evaluate((fn) => {
    const probe = document.createElement("div");
    probe.style.background = `var(--lv-fn-${fn!.toLowerCase()})`;
    document.body.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const card = document.querySelector<HTMLElement>("[data-testid='voicing-loop-preview-chord']")!;
    const style = getComputedStyle(card);
    return { expected, actual: style.borderTopColor, width: style.borderTopWidth };
  }, role);
  expect(painted.width).toBe("2px");
  expect(painted.actual).toBe(painted.expected);

  // C9n: the degree takes that same one function colour (the old card used a second shade).
  const degreeColour = await first.locator("small").evaluate((element) => getComputedStyle(element).color);
  expect(degreeColour).toBe(painted.expected);
});

test("C9n: practice → DAW → 開いて編集 + コードをコピー (no Enter/Space), and the play button keeps its face", async ({ page }) => {
  test.setTimeout(120_000);
  await openPicker(page, [1440, 900]);
  const preview = page.getByTestId("voicing-loop-preview");
  const actions = preview.locator(".lv-vl-preview-actions");
  await expect(actions).toBeVisible();
  const kinds = await actions.evaluate((element) => [...element.children].map((child) => {
    if (child.matches("[data-midi-export-control]")) return "daw";
    if (child.matches("[data-testid='voicing-loop-preview-practice']")) return "practice";
    if (child.matches(".lv-vault-preview-two")) return "two";
    return child.className;
  }));
  expect(kinds).toEqual(["practice", "daw", "two"]);
  await expect(preview.locator("kbd")).toHaveCount(0);
  await expect(page.getByTestId("voicing-loop-preview-practice")).toHaveText("この進行で練習する");
  await expect(page.getByTestId("voicing-loop-preview-audition")).toContainText("再生");
  await expect(page.getByTestId("voicing-loop-preview-open")).toContainText("開いて編集");
  await expect(actions).toContainText("コードをコピー");
  const layout = await preview.evaluate((element) => {
    const facts = element.querySelector(".lv-vl-preview-facts")!.getBoundingClientRect();
    const group = element.querySelector<HTMLElement>(".lv-vl-preview-actions")!;
    const style = getComputedStyle(group);
    return { margin: style.marginTop, border: style.borderTopWidth, gap: group.getBoundingClientRect().top - facts.bottom };
  });
  expect(layout.margin).toBe("12px");
  expect(layout.border).toBe("1px");
  expect(layout.gap).toBeGreaterThanOrEqual(12);
  const audition = page.getByTestId("voicing-loop-preview-audition");
  const before = (await audition.boundingBox())!;
  expect(Math.round(before.height)).toBe(32);
  await audition.click();
  await expect(audition).toHaveAttribute("aria-pressed", "true");
  await expect(audition).toContainText("停止");
  const during = (await audition.boundingBox())!;
  expect(during.width).toBeCloseTo(before.width, 1);
  expect(during.height).toBeCloseTo(before.height, 1);
});

test("P23-31 C9: a saved progression's degrees and role colours agree with the Vault's chips", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p528Direct=1");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
  // A text progression with a key: the same chords and the same key are shown by both screens.
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Cmaj7 | Am7 | Dm7 | G7 |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("P23-31 Vault Parity");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();

  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  const vault = await page.evaluate(() => {
    const row = document.querySelector(".lv-vault-row")!;
    return [...row.querySelectorAll<HTMLElement>(".lv-vault-chip")].map((chip) => ({
      fn: chip.getAttribute("data-fn"),
      degree: chip.querySelector(".lv-vault-chip-degree")?.textContent?.trim() ?? "",
    }));
  });
  expect(vault.length, "the Vault shows the chords").toBeGreaterThan(0);

  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId(ROW)).toHaveCount(1);
  await expect(page.getByTestId("voicing-loop-preview-chord").first()).toBeVisible();
  const picker = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-testid='voicing-loop-preview-chord']")]
    .map((chip) => ({
      fn: chip.getAttribute("data-fn"),
      degree: chip.querySelector("small")?.textContent?.trim() ?? "",
    })));
  const shown = Math.min(vault.length, picker.length);
  expect(shown, "the two screens show at least one chord").toBeGreaterThan(0);
  console.log("P2331-C9", JSON.stringify({ vault, picker }));
  expect(picker.slice(0, shown).map((chip) => chip.fn)).toEqual(vault.slice(0, shown).map((chip) => chip.fn));
  expect(picker.slice(0, shown).map((chip) => chip.degree)).toEqual(vault.slice(0, shown).map((chip) => chip.degree));
});

test("P23-29 C1/L1: the 続きから band appears after a practice and its 続ける opens it", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRealPicker(page, "P23-29 Resume Target");
  // Practise once, so this PC keeps its last practice (L1's record).
  await startPracticeFromRow(page, page.getByTestId(ROW).first());
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible({ timeout: 20_000 });
  // Back on the picker the band has that progression; L1 also says the day comes from that one record.
  await page.locator('[data-nav="voicing-loop"]').click();
  const band = page.getByTestId("voicing-loop-resume");
  await expect(band).toBeVisible();
  await expect(band).toContainText("続きから");
  await expect(band).toContainText("P23-29 Resume Target");
  // P25 V13: the day sits on the band's right.
  await expect(band.locator(".lv-resume-band-when")).toHaveText("きょう");
  await page.getByTestId("voicing-loop-resume-go").click();
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible({ timeout: 20_000 });
  // P23-32 K4: the practice has no BPM field; the header's 共通 BPM is the one it follows.
  await expect(page.getByTestId("global-bpm-value")).toHaveAttribute("aria-valuenow", /^\d+$/);
});

test("P23-29 L10/C5: the right column's main button stays in the window and only the list scrolls", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, true);
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await openPicker(page, [width, height]);
    const main = page.getByTestId(MAIN);
    await expect(main).toBeVisible();
    const box = (await main.boundingBox())!;
    expect(box.y, `${width}x${height}: the top is in the window`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${width}x${height}: the bottom is in the window`).toBeLessThanOrEqual(height + 0.5);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    const measured = await page.evaluate(() => {
      const workspace = document.querySelector<HTMLElement>("[data-testid='voicing-loop-workspace']")!;
      const list = document.querySelector<HTMLElement>("[data-testid='voicing-loop-progression-list']")!;
      const inner = list.querySelector<HTMLElement>("[tabindex='0']")!;
      const preview = document.querySelector<HTMLElement>("[data-testid='voicing-loop-preview']")!;
      return {
        documentScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
        workspaceScroll: workspace.scrollHeight - workspace.clientHeight,
        listOverflowY: getComputedStyle(inner).overflowY,
        listBottom: list.getBoundingClientRect().bottom,
        previewWidth: preview.getBoundingClientRect().width,
        previewLeft: preview.getBoundingClientRect().left,
        listRight: list.getBoundingClientRect().right,
        listWidth: list.getBoundingClientRect().width,
      };
    });
    // L10: the window itself does not scroll; the list's column is the one that scrolls.
    expect(measured.documentScroll, `${width}x${height}: the page does not scroll`).toBeLessThanOrEqual(1);
    expect(measured.workspaceScroll, `${width}x${height}: the workspace does not scroll`).toBeLessThanOrEqual(1);
    expect(measured.listOverflowY, `${width}x${height}: the list scrolls inside its column`).toBe("auto");
    expect(measured.listBottom).toBeLessThanOrEqual(height + 0.5);
    // v5.1 (Progression-Menus.md: list and detail 65:35): the chosen progression is about 35% of the two columns
    // beside the list (was a fixed ~400px column).
    const share = measured.previewWidth / (measured.previewWidth + measured.listWidth);
    expect(share).toBeGreaterThanOrEqual(0.33);
    expect(share).toBeLessThanOrEqual(0.37);
    expect(measured.previewLeft).toBeGreaterThanOrEqual(measured.listRight - 1);
    console.log("P2329-L10", width, height, JSON.stringify({
      mainTop: Math.round(box.y), mainBottom: Math.round(box.y + box.height), mainHeight: Math.round(box.height),
      ...measured, listBottom: Math.round(measured.listBottom), previewWidth: Math.round(measured.previewWidth),
    }));
  }
});

test("P23-29 C1/L4: below 1024px the chosen progression stays beside the list", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, true);
  for (const [width, height] of [[1024, 768], [768, 640]] as const) {
    await openPicker(page, [width, height]);
    const geometry = await page.evaluate(() => {
      const list = document.querySelector<HTMLElement>("[data-testid='voicing-loop-progression-list']")!.getBoundingClientRect();
      const preview = document.querySelector<HTMLElement>("[data-testid='voicing-loop-preview']")!.getBoundingClientRect();
      return { list: { left: list.left, right: list.right, top: list.top, bottom: list.bottom },
        preview: { left: preview.left, right: preview.right, top: preview.top, bottom: preview.bottom } };
    });
    expect(geometry.preview.left, `${width}x${height}: beside the list`).toBeGreaterThanOrEqual(geometry.list.right - 1);
    expect(geometry.list.bottom - geometry.list.top, `${width}x${height}: the list keeps its height`)
      .toBeGreaterThanOrEqual(120);
    console.log("P2329-L4", width, height, JSON.stringify(geometry));
  }
});

test("P23-29 C5: no sideways overflow and no serious or critical axe finding at the four sizes", async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page, true);
  for (const [width, height] of SIZES) {
    await openPicker(page, [width, height]);
    const overflow = await page.evaluate(() => ({
      clientWidth: document.body.clientWidth, scrollWidth: document.body.scrollWidth }));
    console.log("P2329-OVERFLOW", width, height, JSON.stringify(overflow));
    await assertNoHorizontalOverflow(page);
    const axe = await new AxeBuilder({ page: page as never })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const blocking = axe.violations
      .filter((violation) => violation.impact === "critical" || violation.impact === "serious")
      .map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target),
        summary: violation.nodes.map((node) => node.failureSummary) }));
    console.log("P2329-AXE", width, height, JSON.stringify(blocking));
    expect(blocking, `${width}x${height}`).toEqual([]);
  }
});

/** Records every keydown and whether the page consumed it (read after the event has finished bubbling). */
async function recordKeys(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: { key: string; prevented: boolean }[] = [];
    (window as unknown as { __p2329Keys: typeof log }).__p2329Keys = log;
    document.addEventListener("keydown", (event) => {
      const key = event.key;
      setTimeout(() => log.push({ key, prevented: event.defaultPrevented }), 0);
    });
  });
}

async function press(page: Page, key: string): Promise<{ key: string; prevented: boolean }> {
  const count = await page.evaluate(() => (window as unknown as { __p2329Keys: unknown[] }).__p2329Keys.length);
  await page.keyboard.press(key);
  await expect.poll(async () => page.evaluate(
    () => (window as unknown as { __p2329Keys: unknown[] }).__p2329Keys.length)).toBeGreaterThan(count);
  return page.evaluate((at) => (window as unknown as { __p2329Keys: { key: string; prevented: boolean }[] })
    .__p2329Keys[at]!, count);
}

test("P23-29 C5: the arrows pick, Space auditions and Esc stays as it was", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, true);
  await openPicker(page, [1440, 900]);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await recordKeys(page);
  const selected = selectedRow(page);
  // Favourites lead the picker when this fixture is opened.
  await expect(selected).toContainText("Public favourite loop");

  // Down and Up move the pick through the playable rows.
  const down = await press(page, "ArrowDown");
  expect(down).toEqual({ key: "ArrowDown", prevented: true });
  await expect(selected).toContainText("Public second favourite");
  const up = await press(page, "ArrowUp");
  expect(up).toEqual({ key: "ArrowUp", prevented: true });
  await expect(selected).toContainText("Public favourite loop");

  // Space auditions the picked progression (its block is there, so the key is the picker's) and starts no practice.
  const space = await press(page, "Space");
  expect(space).toEqual({ key: " ", prevented: true });
  expect(await page.getByTestId("voicing-loop-current-panel").count()).toBe(0);

  // Esc stays as it was: the picker neither consumes it nor starts anything.
  const escape = await press(page, "Escape");
  expect(escape).toEqual({ key: "Escape", prevented: false });
  await expect(selected).toContainText("Public favourite loop");
  expect(await page.getByTestId("voicing-loop-current-panel").count()).toBe(0);
});

test("P23-29 C5: Enter starts the picked progression", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRealPicker(page, "P23-29 Enter Target");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("global-bpm-value")).toHaveAttribute("aria-valuenow", /^\d+$/);
});

test("P23-29 photos: 続きから at 1440x900, 1280x720, 1024x768 and 768x640", async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page, true);
  for (const [width, height] of SIZES) {
    await openPicker(page, [width, height]);
    await expect(page.getByTestId("voicing-loop-resume")).toBeVisible();
    await shoot(page, `resume-${width}x${height}`);
    // P23-31's own photos of the picker (degrees and role colours in the rows and the right column).
    if (width === 1440 || width === 1280) {
      await page.screenshot({ path: `p89-generated/p23-31/vl-picker-${width}x${height}.png` });
    }
  }
});

test("P23-29 photos: no 続きから, a search and the unavailable row at 1440x900 and 1280x720", async ({ page }) => {
  test.setTimeout(180_000);
  await seed(page, false);
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await openPicker(page, [width, height]);
    await expect(page.getByTestId("voicing-loop-resume")).toHaveCount(0);
    await shoot(page, `no-resume-${width}x${height}`);

    await page.locator("#voicing-loop-progression-search").fill("Public");
    await expect(page.getByTestId("voicing-loop-section-results")).toBeVisible();
    await shoot(page, `search-${width}x${height}`);
    await page.locator("#voicing-loop-progression-search").fill("");
    await expect(page.getByTestId("voicing-loop-section-favorites")).toBeVisible();

    // 練習できない行を選ぼうとした所: it stays unpicked and starts nothing.
    const unavailable = page.getByTestId(ROW).filter({ hasText: "Public unavailable loop" });
    const box = (await unavailable.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(unavailable).not.toHaveAttribute("data-selected", "true");
    expect(await page.getByTestId("voicing-loop-current-panel").count()).toBe(0);
    await shoot(page, `unavailable-${width}x${height}`);
  }
});

test("C10a: the right column ends with its actions at 1440 and 1280 (no empty stretch)", async ({ page }) => {
  test.setTimeout(120_000);
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await openPicker(page, [width, height]);
    const gap = await page.getByTestId("voicing-loop-preview").evaluate((pane) => {
      const actions = pane.querySelector<HTMLElement>(".lv-vl-preview-actions")!;
      return Math.abs(pane.getBoundingClientRect().bottom - actions.getBoundingClientRect().bottom);
    });
    expect(gap, `${width}x${height}`).toBeLessThanOrEqual(1);
  }
});

test("C10b: the Voicing Loop's DAW, 開いて編集 and コードをコピー take the Vault's faces", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRealPicker(page, "C10b Match Target");
  const read = () => page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>("[data-testid='voicing-loop-preview'], [data-testid='vault-preview']")!;
    const styleOf = (element: Element | null) => {
      if (!element) return null;
      const style = getComputedStyle(element);
      return { height: style.height, background: style.backgroundColor, borderTop: style.borderTopColor, radius: style.borderRadius, fontSize: style.fontSize, fontWeight: style.fontWeight };
    };
    const midi = pane.querySelector<HTMLElement>(".lv-midi-export-button");
    const buttons = [...pane.querySelectorAll<HTMLElement>(".lv-vault-preview-two button")];
    const open = buttons.find((button) => button.textContent?.includes("開いて編集")) ?? null;
    const copy = buttons.find((button) => button.textContent?.includes("コードをコピー")) ?? null;
    const group = pane.querySelector<HTMLElement>(".lv-vault-preview-actions, .lv-vl-preview-actions")!;
    const groupStyle = getComputedStyle(group);
    const inner = group.clientWidth - parseFloat(groupStyle.paddingLeft) - parseFloat(groupStyle.paddingRight);
    return { midi: styleOf(midi), open: styleOf(open), copy: styleOf(copy), midiWidth: midi?.getBoundingClientRect().width ?? 0, inner };
  });
  const vl = await read();
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "C10b Match Target" }).first();
  await expect(row).toBeVisible();
  const preview = page.getByTestId("vault-preview");
  if (!(await preview.isVisible())) await row.locator(".lv-vault-progression").click();
  await expect(preview).toBeVisible();
  const vault = await read();
  for (const key of ["midi", "open", "copy"] as const) {
    expect(vl[key], `Voicing Loop ${key}`).toEqual({ ...vault[key], background: "rgb(34, 43, 38)" });
    expect(vault[key]?.background).toBe("rgb(34, 41, 38)");
  }
  expect(Math.abs(vl.midiWidth - vl.inner), "Voicing Loop DAW width").toBeLessThanOrEqual(2);
  expect(Math.abs(vault.midiWidth - vault.inner), "Vault DAW width").toBeLessThanOrEqual(2);
});

test("C10c: the VL play button takes the Vault's red stop face while it plays", async ({ page }) => {
  test.setTimeout(120_000);
  await openPicker(page, [1440, 900]);
  const button = page.getByTestId("voicing-loop-preview-audition");
  const before = (await button.boundingBox())!;
  expect(await button.locator('[data-testid="playing-mark"]').count()).toBe(0);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  // The button's colour transition settles before the reading.
  await page.waitForTimeout(300);
  const colours = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, border: style.borderTopColor };
  });
  expect(colours).toEqual({ color: "rgb(254, 205, 211)", border: "rgba(251, 113, 133, 0.68)" });
  expect(await button.locator('[data-testid="playing-mark"]').count()).toBe(0);
  await expect(button).toContainText("停止");
  const during = (await button.boundingBox())!;
  expect(during.width).toBeCloseTo(before.width, 1);
  expect(during.height).toBeCloseTo(before.height, 1);
});

test("C12k: the Vault and the Voicing Loop show the same 再生 button under the roll", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRealPicker(page, "C12k same button");
  const face = async (paneId: string) => {
    const pane = page.getByTestId(paneId);
    await expect(pane, paneId).toBeVisible();
    const roll = pane.locator(".lv-home-roll");
    await expect(roll, `${paneId}: roll`).toBeVisible();
    const rollBottom = await roll.evaluate((element) => element.getBoundingClientRect().bottom);
    const play = pane.locator(".lv-vault-preview-play");
    const button = play.getByRole("button", { name: /^この進行を(?:試聴|止める)$/ });
    const read = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        height: style.height, fontSize: style.fontSize, background: style.backgroundColor, border: style.borderTopColor,
        text: element.textContent, pressed: element.getAttribute("aria-pressed"),
      };
    });
    return { ...read, gap: (await button.evaluate((element) => element.getBoundingClientRect().top)) - rollBottom, button };
  };

  const voicing = await face("voicing-loop-preview");
  expect(voicing.text).toBe("再生");
  expect(voicing.gap).toBeGreaterThanOrEqual(8);
  expect(voicing.gap).toBeLessThanOrEqual(12);
  await voicing.button.click();
  await expect(voicing.button).toHaveAttribute("aria-pressed", "true");
  await expect(voicing.button).toContainText("停止");
  await voicing.button.click();
  await expect(voicing.button).toHaveAttribute("aria-pressed", "false");

  await page.locator('[data-nav="vault"]').click();
  const vault = await face("vault-preview");
  expect(vault.text).toBe("再生");
  expect(vault.gap).toBeGreaterThanOrEqual(8);
  expect(vault.gap).toBeLessThanOrEqual(12);
  expect({ height: vault.height, fontSize: vault.fontSize, background: vault.background, border: vault.border })
    .toEqual({ height: voicing.height, fontSize: voicing.fontSize, background: "rgb(34, 41, 38)", border: voicing.border });
  const restart = page.getByTestId("vault-preview").getByRole("button", { name: "先頭から再生", exact: true });
  await expect(restart).toBeVisible();
  const playBox = (await vault.button.boundingBox())!;
  const restartBox = (await restart.boundingBox())!;
  expect(restartBox.width).toBeCloseTo(playBox.width, 1);
  expect(restartBox.height).toBeCloseTo(playBox.height, 1);
  await vault.button.click();
  await expect(vault.button).toHaveAttribute("aria-pressed", "true");
  await expect(vault.button).toContainText("停止");
  await vault.button.click();
  await expect(vault.button).toHaveAttribute("aria-pressed", "false");
  await restart.click();
  await expect(vault.button).toHaveAttribute("aria-pressed", "true");
  await vault.button.click();
  await expect(vault.button).toHaveAttribute("aria-pressed", "false");
});

test("P23-29 photos: a starred row at 1440x900 and 1280x720", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRealPicker(page, "P23-29 Star Target");
  const row = page.getByTestId(ROW).first();
  const star = row.getByTestId("voicing-loop-favorite");
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await shoot(page, "favorite-toggle-1440x900");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByTestId(MAIN)).toBeVisible();
  await shoot(page, "favorite-toggle-1280x720");
});

test("R6: the entrance jacket/disc move without moving the title, including in the active picker", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openPicker(page, [1440, 900]);
  const album = page.locator(".lv-vl-picker-album");
  const jacket = album.locator(".lv-vl-picker-jacket");
  const disc = album.locator(".lv-vl-picker-disc");
  const title = page.getByTestId("voicing-loop-preview-title");
  const coords = await title.boundingBox();
  const transform = (el: Element) => getComputedStyle(el).transform;
  const idle = await disc.evaluate(transform);
  await album.hover();
  await expect.poll(() => jacket.evaluate(transform)).not.toBe("none");
  await expect.poll(() => disc.evaluate(transform)).not.toBe(idle);
  expect(await title.boundingBox()).toEqual(coords);
  await page.mouse.move(0, 0);
  await expect.poll(() => jacket.evaluate(transform)).toBe("none");
  await page.getByTestId("voicing-loop-preview-favorite").focus();
  await expect.poll(() => jacket.evaluate(transform)).not.toBe("none");
  await page.getByTestId("voicing-loop-filter-all").click();
  await album.hover();
  await expect.poll(() => jacket.evaluate(transform)).not.toBe("none");
  await expect.poll(() => disc.evaluate(transform)).not.toBe(idle);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPicker(page, [1440, 900]);
  await album.hover();
  await expect.poll(() => jacket.evaluate(transform)).toBe("none");
  await expect.poll(() => disc.evaluate(transform)).toBe("none");
});

test("R6 Voicing picker no results clears actionable preview and restores the same choice", async ({ page }) => {
  await page.setViewportSize({width:1440,height:900});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await openRealPicker(page,"照合用の進行");
  for (const size of [[1440,900],[768,640]] as const) {
    await page.setViewportSize({ width:size[0], height:size[1] });
    const title=page.getByTestId("voicing-loop-preview-title");
    const search=page.locator("#voicing-loop-progression-search");
    await expect(title).toHaveText("照合用の進行");
    await page.getByTestId("voicing-loop-preview-audition").click();
    await expect(page.getByTestId("voicing-loop-preview-audition")).toContainText("停止");
    await search.fill("この名前の曲はありません");
    await expect(page.getByTestId(ROW)).toHaveCount(0);
    await expect(page.getByTestId("voicing-loop-preview-empty")).toBeVisible();
    await expect(title).toHaveCount(0);
    await expect(page.getByTestId(MAIN)).toHaveCount(0);
    await expect(page.getByTestId("voicing-loop-preview-audition")).toHaveCount(0);
    await expect(page.getByTestId("voicing-loop-preview-open")).toHaveCount(0);
    await page.getByTestId("voicing-loop-progression-list").locator('[tabindex="0"]').focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("voicing-loop-picker-tools")).toBeVisible();
    await page.getByTestId("voicing-loop-filter-reset").click();
    await expect(search).toHaveValue("");
    await expect(title).toHaveText("照合用の進行");
    await expect(page.getByTestId("voicing-loop-preview-audition")).toContainText("再生");
    await expect(page.getByTestId(MAIN)).toBeVisible();
  }
});
