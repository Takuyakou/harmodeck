import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { assertNoHorizontalOverflow } from "./helpers/app";

/**
 * P23-32: the Voicing Loop practice screen, mock A′ (the transport under the keyboard).
 * Shape is checked as numbers (positions, heights, overflow); the photos are for the lead's review.
 * C4 (T1/T2: the back button and the head) is a unit check in ProgressionVoicingPracticeView.test.tsx.
 */
const OUT = "p89-generated/p23-32";
const SIZES = [[1440, 900], [1280, 720]] as const;

async function openLoop(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible()) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-left-hand")).toBeVisible();
  await page.waitForTimeout(250);
}

async function shoot(page: Page, name: string) {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

/** 1440×900 fits the whole practice; 1280×720 may scroll inside the pane but keeps 70px of drawn keys. */
test("P23-32 C1: the practice fits 1440×900 and keeps 70px of keys at 1280×720", async ({ page }) => {
  test.setTimeout(240_000);
  const measured: Array<Record<string, unknown>> = [];
  for (const [width, height] of SIZES) {
    await openLoop(page, width, height);
    const info = await page.evaluate(() => {
      const round = (value: number) => Math.round(value * 10) / 10;
      const workspace = document.querySelector<HTMLElement>('[data-testid="voicing-loop-workspace"]')!;
      const svg = document.querySelector<SVGElement>("[data-keyboard-layout='wide-88'] svg")!;
      const main = document.getElementById("main-content")!;
      return {
        clientH: workspace.clientHeight,
        scrollH: workspace.scrollHeight,
        clientW: workspace.clientWidth,
        scrollW: workspace.scrollWidth,
        svgH: round(svg.getBoundingClientRect().height),
        mainScroll: main.scrollTop,
        rootScroll: document.getElementById("root")!.scrollTop,
        docScroll: document.scrollingElement!.scrollTop,
        docWidth: [document.scrollingElement!.scrollWidth, document.scrollingElement!.clientWidth],
      };
    });
    console.log("P2332-C1", `${width}x${height}`, JSON.stringify(info));
    measured.push({ size: `${width}x${height}`, ...info });
    expect(info.docWidth[0]!, `${width}: document width`).toBeLessThanOrEqual(info.docWidth[1]! + 1);
    expect(info.docScroll, `${width}: the document does not scroll`).toBe(0);
    expect(info.rootScroll, `${width}: #root does not scroll`).toBe(0);
    expect(info.mainScroll, `${width}: #main-content does not scroll`).toBe(0);
    if (width === 1440) {
      // 1440×900: the whole practice fits its pane (the mock's aim; the drawn keys are then ~88px here).
      expect(info.scrollH, "1440: the pane does not scroll").toBeLessThanOrEqual(info.clientH + 1);
      expect(info.svgH, "1440: drawn keys").toBeGreaterThanOrEqual(85);
    } else {
      // 1280×720: the lead's decision — the pane may scroll, and the drawn keyboard keeps its 70px floor.
      expect(info.svgH, "1280: drawn keys").toBeGreaterThanOrEqual(70);
    }
    // At the end of the pane's scroll the keys and the whole transport bar are visible together.
    const bottom = await page.evaluate(() => {
      const workspace = document.querySelector<HTMLElement>('[data-testid="voicing-loop-workspace"]')!;
      workspace.scrollTop = workspace.scrollHeight;
      const pane = workspace.getBoundingClientRect();
      const bar = document.querySelector<HTMLElement>('[data-testid="voicing-loop-transport"]')!.getBoundingClientRect();
      const keys = document.querySelector<SVGElement>("[data-keyboard-layout='wide-88'] svg")!.getBoundingClientRect();
      return {
        barInside: bar.top >= pane.top - 1 && bar.bottom <= pane.bottom + 1,
        keysInside: keys.top >= pane.top - 1 && keys.bottom <= pane.bottom + 1,
        startVisible: (() => {
          const start = document.querySelector<HTMLElement>('[data-testid="voicing-loop-transport"] button')!;
          const box = start.getBoundingClientRect();
          return box.width > 0 && box.bottom <= pane.bottom + 1 && box.top >= pane.top - 1;
        })(),
      };
    });
    expect(bottom.barInside, `${width}: the whole bar at the end of the scroll`).toBe(true);
    expect(bottom.keysInside, `${width}: the keys at the end of the scroll`).toBe(true);
    expect(bottom.startVisible, `${width}: the start button inside the window`).toBe(true);
    await shoot(page, `practice-${width}x${height}-stopped`);
  }
  // 100px is the mock's own keyboard size (kept as a goal, not a gate): log where 1440 landed.
  console.log("P2332-C1-RESULT", JSON.stringify(measured));
});

/** The order of the rows is the mock's: head → controls → current/next → strip → keyboard → transport. */
test("P23-32 C2: the rows keep the mock A′ order at both sizes", async ({ page }) => {
  test.setTimeout(180_000);
  for (const [width, height] of SIZES) {
    await openLoop(page, width, height);
    const order = await page.evaluate(() => {
      const round = (value: number) => Math.round(value * 10) / 10;
      const top = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        return element ? round(element.getBoundingClientRect().top) : null;
      };
      const keys = document.querySelector<SVGElement>("[data-keyboard-layout='wide-88'] svg")!.getBoundingClientRect();
      return {
        head: top('[data-testid="voicing-loop-head"]'),
        inline: top(".lv-vl-head-inline"),
        controls: top('[data-testid="voicing-loop-controls"]'),
        sourceGroup: top('[data-testid="voicing-loop-source-group"]'),
        current: top('[data-testid="voicing-loop-current-panel"]'),
        next: top('[data-testid="voicing-loop-next-panel"]'),
        timeline: top('[data-testid="voicing-loop-timeline"]'),
        detail: top('[data-testid="voicing-loop-detail"]'),
        transport: top('[data-testid="voicing-loop-transport"]'),
        keysBottom: round(keys.bottom),
        backLeft: (() => {
          const back = document.querySelector<HTMLElement>("[data-testid='voicing-loop-back']")!.getBoundingClientRect();
          return round(back.x);
        })(),
        inlineLeft: (() => {
          const inline = document.querySelector<HTMLElement>(".lv-vl-head-inline")!.getBoundingClientRect();
          return round(inline.x);
        })(),
        sourceLeft: (() => {
          const source = document.querySelector<HTMLElement>('[data-testid="voicing-loop-source-group"]')!.getBoundingClientRect();
          return round(source.x);
        })(),
        controlsLeft: ((): number | null => {
          const panel = document.querySelector<HTMLElement>('[data-testid="voicing-loop-controls"]')!.getBoundingClientRect();
          return round(panel.x);
        })(),
      };
    });
    console.log("P2332-C2", `${width}x${height}`, JSON.stringify(order));
    // 1440: the head is a row of its own (the back button starts it). 1280: the head is inline at the start of
    // the controls row — the row is the 「音の出どころ」 row, so the back button starts inside it.
    if (width === 1440) {
      expect(order.head).not.toBeNull();
      expect(order.controls!).toBeGreaterThan(order.head!);
      expect(order.backLeft!).toBeLessThan(order.controlsLeft! + 20);
    } else {
      expect(order.head).toBe(0); // display:none — the inline copy is the one drawn
      expect(order.inline!).toBeGreaterThanOrEqual(order.controls! - 1);
      expect(order.inline!).toBeLessThanOrEqual(order.controls! + 40);
      expect(order.inlineLeft!, `${width}: the head inline starts the row`).toBeLessThan(order.sourceLeft!);
    }
    // Current and next are the two columns of one row; everything else follows in the mock's order.
    expect(order.next, `${width}: next beside current`).toBe(order.current);
    for (const [label, upper, lower] of [
      ["current after controls", order.controls, order.current],
      ["strip after current/next", order.next, order.timeline],
      ["keyboard after strip", order.timeline, order.detail],
      ["transport after keyboard", order.detail, order.transport],
    ] as const) {
      expect(lower, `${width}: ${label}`).toBeGreaterThan(upper!);
    }
    expect(order.transport!, `${width}: the bar starts below the drawn keys`).toBeGreaterThanOrEqual(order.keysBottom!);
  }
});

/** 1024×768 and 768×640: nothing spills sideways; only the pane scrolls vertically. */
test("P23-32 C3: 1024×768 and 768×640 keep everything in the window", async ({ page }) => {
  test.setTimeout(240_000);
  for (const [width, height] of [[1024, 768], [768, 640]] as const) {
    await openLoop(page, width, height);
    await assertNoHorizontalOverflow(page);
    const info = await page.evaluate(() => {
      const workspace = document.querySelector<HTMLElement>('[data-testid="voicing-loop-workspace"]')!;
      // Only the pane is scrolled: the window, #root and #main-content have to stay where they are.
      workspace.scrollTop = 160;
      return {
        docScroll: document.scrollingElement!.scrollTop,
        rootScroll: document.getElementById("root")!.scrollTop,
        workspaceOverflow: getComputedStyle(workspace).overflowY,
        workspaceScrolls: workspace.scrollHeight > workspace.clientHeight + 1,
        workspaceScrollTop: workspace.scrollTop,
        workspaceWidth: [workspace.scrollWidth, workspace.clientWidth],
      };
    });
    console.log("P2332-C3", `${width}x${height}`, JSON.stringify(info));
    expect(info.docScroll, `${width}: the document`).toBe(0);
    expect(info.rootScroll, `${width}: #root`).toBe(0);
    expect(info.workspaceWidth[0]!, `${width}: pane width`).toBeLessThanOrEqual(info.workspaceWidth[1]! + 1);
    expect(["auto", "scroll"], `${width}: the pane is the scroller`).toContain(info.workspaceOverflow);
    await shoot(page, `practice-${width}x${height}-stopped`);
  }
});

/** P4: the rule's internal names moved into the i beside the candidate row. */
test("P23-32 C5: no rule name is visible; the i carries it", async ({ page }) => {
  await openLoop(page, 1440, 900);
  const explanation = page.getByTestId("voicing-loop-current-explanation");
  await expect(explanation).toBeVisible();
  const text = await explanation.innerText();
  expect(text).not.toContain("P5.33");
  expect(text).not.toContain("ルール");
  const info = explanation.locator(".lv-vl-rule-info");
  await expect(info).toHaveAttribute("role", "img");
  // P25-16 N5: the i now starts with the top note's meaning, then the rule's names.
  await expect(info).toHaveAttribute("aria-label", /いちばん上の音:.*ルール P5\.33-GEN-[A-Z]+-MAJ7 · /);
  // V411-01 §4-1: the same words are the shared hover chip now, not the Windows title.
  await expect(info.locator(".lv-tip")).toHaveAttribute("data-tip", /いちばん上の音:[\s\S]*ルール P5\.33-GEN-/);
  expect(await info.innerText()).toBe("i");
});

/** K4/K5: the bar has no BPM field, range clear or MIDI line, and its three state words. */
test("P23-32 C6: the bar keeps three state words and no BPM / range clear / MIDI line", async ({ page }) => {
  test.setTimeout(240_000);
  for (const [width, height] of SIZES) {
    await openLoop(page, width, height);
    const workspace = page.getByTestId("voicing-loop-workspace");
    const transport = page.getByTestId("voicing-loop-transport");
    await expect(workspace.locator("#voicing-loop-bpm")).toHaveCount(0);
    await expect(workspace.getByTestId("voicing-loop-range-clear")).toHaveCount(0);
    await expect(workspace.getByTestId("voicing-loop-midi-status")).toHaveCount(0);
    await expect(workspace.getByTestId("voicing-loop-transport-midi-row")).toHaveCount(0);
    await expect(transport).toContainText("停止中");
    await page.getByLabel("カウントイン").selectOption("0");
    await transport.getByRole("button", { name: /開始/ }).click();
    await expect(transport).toContainText("再生中");
    await shoot(page, `practice-${width}x${height}-playing`);
    await transport.getByRole("button", { name: /一時停止/ }).click();
    await expect(transport).toContainText("一時停止中");
    // The × beside 「ここから n」 is the only range clear, and it only exists with a pending start.
    await page.getByTestId("voicing-loop-event").nth(1).click({ button: "right" });
    await expect(workspace.getByTestId("voicing-loop-range-clear")).toHaveCount(1);
    await shoot(page, `practice-${width}x${height}-range`);
    await workspace.getByTestId("voicing-loop-range-clear").click();
    await expect(workspace.getByTestId("voicing-loop-range-clear")).toHaveCount(0);
    await expect(transport).toContainText("一時停止中");
    await transport.getByRole("button", { name: /停止/ }).click();
    await expect(transport).toContainText("停止中");
  }
});

/** P26 C12f: 運指・お手本の音・弾き合わせ are named buttons that stay readable on the one transport line. */
test("C12f: the three named buttons keep their words at 1440×900, 1280×720 and 1024×720", async ({ page }) => {
  test.setTimeout(240_000);
  const OUT12 = "p89-generated/P26-C12";
  mkdirSync(OUT12, { recursive: true });
  const measured: Array<Record<string, unknown>> = [];
  const face = (button: Locator) => button.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      pressed: element.getAttribute("aria-pressed") === "true",
      color: style.color,
      backgroundColor: style.backgroundColor,
      borderColor: style.borderColor,
    };
  });
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 720]] as const) {
    await openLoop(page, width, height);
    const workspace = page.getByTestId("voicing-loop-workspace");
    await workspace.getByTestId("voicing-loop-event").nth(1).click({ button: "right" });
    await workspace.getByTestId("voicing-loop-event").nth(3).click({ button: "right" });
    await expect(workspace.getByTestId("voicing-loop-range-chip")).toContainText("2〜4");

    for (const name of ["運指", "お手本の音", "弾き合わせ"] as const) {
      const button = workspace.getByRole("button", { name, exact: true });
      await expect(button, `${width}: ${name}`).toBeVisible();
      const letters = await button.evaluate((element) => {
        // V411-01 §4-1: the hover chip is an overlay, not part of the words; it is kept out of the fit check.
        const chips = [...element.querySelectorAll<HTMLElement>(".lv-tip")];
        chips.forEach((chip) => { chip.style.display = "none"; });
        const fits = element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1;
        chips.forEach((chip) => { chip.style.display = ""; });
        return {
          text: element.textContent,
          width: element.getBoundingClientRect().width,
          height: element.getBoundingClientRect().height,
          fits,
        };
      });
      expect(letters.text).toBe(name);
      expect(letters.width).toBeGreaterThan(0);
      expect(letters.fits, `${width}: ${name} letters are not cut`).toBe(true);
    }

    // Pressing swaps aria-pressed and the chosen face. The face fades in (the shared button transition), so the colour is
    // read after it settles.
    const fingering = workspace.getByRole("button", { name: "運指", exact: true });
    const before = await face(fingering);
    await fingering.click();
    await page.waitForTimeout(250);
    const after = await face(fingering);
    expect(after.pressed).toBe(!before.pressed);
    expect(after.backgroundColor).not.toBe(before.backgroundColor);
    expect(after.color).not.toBe(before.color);
    await fingering.click();
    await page.waitForTimeout(250);
    expect((await face(fingering)).pressed).toBe(before.pressed);
    const reference = workspace.getByRole("button", { name: "お手本の音", exact: true });
    await reference.click();
    await expect(reference).toHaveAttribute("aria-pressed", "false");
    await reference.click();
    await expect(reference).toHaveAttribute("aria-pressed", "true");
    const playAlong = workspace.getByRole("button", { name: "弾き合わせ", exact: true });
    await expect(playAlong).toHaveAttribute("aria-pressed", "false");
    await expect(playAlong).toBeDisabled();
    // V411-02 §4-2-2: the disabled 弾き合わせ still carries a chip, with its own words.
    expect(await workspace.locator(".lv-tip-host .lv-tip[data-tip*='MIDI 鍵盤をつなぐと']").count()).toBeGreaterThan(0);

    // One line, no sideways overflow, the same frame height as before.
    const transport = workspace.getByTestId("voicing-loop-transport");
    const row = workspace.getByTestId("voicing-loop-transport-primary");
    const box = (await transport.boundingBox())!;
    const layout = await row.evaluate((element) => {
      const round = (value: number) => Math.round(value * 10) / 10;
      const own = element.getBoundingClientRect();
      return {
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        rowTop: round(own.top),
        rowBottom: round(own.bottom),
        childTops: [...element.children].map((child) => round(child.getBoundingClientRect().top)),
      };
    });
    measured.push({ size: `${width}x${height}`, transportHeight: box.height, ...layout });
    expect(layout.scrollWidth, `${width}: no sideways overflow`).toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(layout.scrollHeight, `${width}: one line`).toBeLessThanOrEqual(layout.clientHeight + 1);
    for (const top of layout.childTops) {
      expect(top, `${width}: every child stays on the row`).toBeGreaterThanOrEqual(layout.rowTop - 0.5);
      expect(top).toBeLessThanOrEqual(layout.rowBottom + 0.5);
    }
    expect(Math.round(box.height), `${width}: the row height does not change`).toBe(height <= 760 ? 42 : 48);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: `${OUT12}/voicing-loop-lower-row-${width}x${height}.png` });
  }
  console.log("C12F_MEASURED", JSON.stringify(measured));
});

/** P26 C12i: changing only the source keeps the card, inside a range too, and stops on it while playing. */
test("C12i: a source switch keeps card 3, with a range and while playing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=p11-saved");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-left-hand")).toBeVisible();
  const position = page.getByTestId("voicing-loop-position-metric");
  const cards = page.getByTestId("voicing-loop-event");
  const source = (name: string) => page.getByTestId("voicing-loop-source-group").getByRole("radio", { name, exact: true });
  await cards.nth(2).click();
  await expect(position).toContainText("3 / 8");
  for (const name of ["自動生成", "元MIDI", "カスタム", "保存した音", "元MIDI"]) {
    await source(name).click();
    await expect(position, name).toContainText("3 / 8");
  }

  // 範囲 2〜4: the card and the range both stay.
  await cards.nth(1).click({ button: "right" });
  await cards.nth(3).click({ button: "right" });
  await expect(page.getByTestId("voicing-loop-range-chip")).toContainText("2〜4");
  await source("自動生成").click();
  await expect(position).toContainText("3 / 8");
  await expect(page.getByTestId("voicing-loop-range-chip")).toContainText("2〜4");
  await page.getByTestId("voicing-loop-range-chip").click();
  await expect(page.getByTestId("voicing-loop-range-chip")).toHaveCount(0);

  // Playing on card 3: the switch stops and the card stays (count-in first, since changing it starts from card 1).
  await page.getByLabel("カウントイン").selectOption("0");
  await cards.nth(2).click();
  await expect(position).toContainText("3 / 8");
  await page.getByRole("button", { name: "開始", exact: true }).click();
  await expect(page.getByTestId("voicing-loop-transport")).toContainText("再生中");
  await source("元MIDI").click();
  await expect(page.getByTestId("voicing-loop-transport")).toContainText("停止中");
  await expect(position).toContainText("3 / 8");
});

/** The trigger remains in the controls row; R6 shows the reference above the whole practice screen. */
test("C12j: the ? opens a centered shortcut dialog and preserves the practice key rules", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const measured: Array<Record<string, unknown>> = [];
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 720], [768, 640]] as const) {
    await openLoop(page, width, height);
    const button = page.getByTestId("voicing-loop-shortcuts-button");
    await expect(button, `${width}: ?`).toBeVisible();
    const geometry = await page.evaluate(() => {
      const rowElement = document.querySelector<HTMLElement>("[data-testid='voicing-loop-controls-row']")!;
      const buttonElement = document.querySelector<HTMLElement>("[data-testid='voicing-loop-shortcuts-button']")!;
      const rowBox = rowElement.getBoundingClientRect();
      const buttonBox = buttonElement.getBoundingClientRect();
      return {
        rowHeight: Math.round(rowBox.height),
        rightGap: Math.round(rowBox.right - buttonBox.right),
        topGap: Math.round(buttonBox.top - rowBox.top),
        overflow: rowElement.scrollWidth - rowElement.clientWidth,
        childTops: [...rowElement.children].map((child) => Math.round(child.getBoundingClientRect().top)),
      };
    });
    measured.push({ size: `${width}x${height}`, ...geometry });
    expect(Math.abs(geometry.rightGap), `${width}: right end`).toBeLessThanOrEqual(2);
    expect(geometry.overflow, `${width}: no sideways overflow`).toBeLessThanOrEqual(0);
    // The row is one line at 1440 and 1280. At 1024 the pane is 912px, under the app's 960px breakpoint,
    // so the existing layout already wraps the source group onto its own line (the ? joins the last line).
    if (width >= 1280) expect(geometry.rowHeight, `${width}: one row`).toBeLessThanOrEqual(40);

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const dialog = page.getByRole("dialog", { name: "キー操作" });
    const box = dialog.getByTestId("voicing-loop-shortcuts");
    const close = dialog.getByRole("button", { name: "閉じる", exact: true });
    await expect(box).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog.locator("dt > kbd")).toHaveCount(9);
    const rect = (await dialog.boundingBox())!;
    expect(rect.x + rect.width / 2, "horizontal center").toBeCloseTo(width / 2, 0);
    expect(rect.y + rect.height / 2, "vertical center").toBeCloseTo(height / 2, 0);
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    const text = await box.innerText();
    for (const key of ["Space", "Esc", "← / →", "Home / End", "F", "M", "R", "右クリック(カード・進行の帯)", "Shift + 右クリック"]) {
      expect(text, `${width}: ${key}`).toContain(key);
    }
    expect(text).toContain("文字を入れる欄にいる時と、運指の編集・まとめて変える窓が開いている時は、キー操作は効きません。");
    await close.click();
    await expect(box).toHaveCount(0);
    await expect(button).toBeFocused();

    // Outside and Esc close it; Esc leaves the playback running and returns focus to the button.
    await button.click();
    await expect(box).toBeVisible();
    await page.locator("[data-modal-backdrop]").click({ position: { x: 4, y: 4 } });
    await expect(box).toHaveCount(0);
    await page.getByLabel("カウントイン").selectOption("0");
    await page.getByRole("button", { name: "開始", exact: true }).click();
    await expect(page.getByTestId("voicing-loop-transport")).toContainText("再生中");
    await button.click();
    await expect(box).toBeVisible();
    // Send Space to the dialog itself, not the focused close button.
    await dialog.focus();
    const metronome = page.getByTestId("global-metronome");
    const beforeMetronome = await metronome.getAttribute("aria-pressed");
    await page.keyboard.press("Space");
    await page.keyboard.press("m");
    await expect(metronome).toHaveAttribute("aria-pressed", beforeMetronome!);
    await expect(page.getByTestId("voicing-loop-transport")).toContainText("再生中");
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page.getByTestId("voicing-loop-transport")).toContainText("再生中");
    await page.getByRole("button", { name: "停止", exact: true }).click();
    await expect(page.getByTestId("voicing-loop-transport")).toContainText("停止中");
  }
  console.log("C12J_MEASURED", JSON.stringify(measured));
});

/** C7: axe has no serious/critical finding, and Space still runs the transport. */
test("P23-32 C7: axe is clean at 1440×900 and Space runs the transport", async ({ page }) => {
  test.setTimeout(180_000);
  await openLoop(page, 1440, 900);
  const axe = await new AxeBuilder({ page: page as never })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const blocking = axe.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  console.log("P2332-AXE", JSON.stringify(blocking.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))));
  expect(blocking.map((violation) => violation.id)).toEqual([]);

  await page.locator("body").click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Space");
  await expect(page.getByTestId("voicing-loop-transport")).toContainText("再生中");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("voicing-loop-transport")).toContainText("一時停止中");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("voicing-loop-transport")).toContainText("停止中");
});

// ---- P25 V6/V7/V10 steady checks: moved here from p25-v-steady (P26 B3). ----

/**
 * P25 V6・V7・V10 (V0): a switch in Voicing Loop moves nothing else. Before and after each switch the parts below keep
 * their `getBoundingClientRect` (差 0.5px 未満). Each switch prints one line `V… <switch> @<w>x<h>: max drift …px`.
 */
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Boxes = Record<string, Box>;

const V6_PARTS = {
  "今のコード": "[data-testid='voicing-loop-current-panel']",
  "次": "[data-testid='voicing-loop-next-panel']",
  "進行": "[data-testid='voicing-loop-timeline']",
  "鍵盤": "[data-testid='voicing-loop-detail']",
  "下の帯": "[data-testid='voicing-loop-transport']",
};

async function steadyOpenLoop(page: Page, width: number, height: number, query = "p527Status=p533-rules", midi = false) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width, height });
  await page.goto(`/?${query}${midi ? "&p12=midi" : ""}`);
  await page.evaluate(() => { localStorage.removeItem("loop-vault:voicing-loop-shape:v1"); localStorage.removeItem("lv-voicing-loop-play-along"); });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="voicing-loop"]').click();
  if (midi) await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect(); });
  await expect(page.getByTestId("voicing-loop-workspace")).toBeVisible();
  await settle(page);
}

/** Past every motion (the longest is 260ms) and two frames. */
const settle = (page: Page) => page.waitForTimeout(400);

function measure(page: Page, parts: Record<string, string>): Promise<Boxes> {
  return page.evaluate((entries) => Object.fromEntries(entries.flatMap(([name, selector]) =>
    [...document.querySelectorAll(selector)].map((node, index, all) => {
      const rect = node.getBoundingClientRect();
      return [all.length > 1 ? `${name}${index + 1}` : name, { left: rect.left, top: rect.top, width: rect.width, height: rect.height }];
    }))), Object.entries(parts));
}

function drift(before: Boxes, after: Boxes, keys: readonly (keyof Box)[]): { readonly max: number; readonly worst: string } {
  let max = 0;
  let worst = "-";
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[name];
    const b = after[name];
    if (!a || !b) return { max: Number.POSITIVE_INFINITY, worst: `${name} ${a ? "gone" : "came"}` };
    for (const key of keys) {
      const value = Math.abs(a[key] - b[key]);
      if (value > max) { max = value; worst = `${name}.${key} ${a[key].toFixed(1)}→${b[key].toFixed(1)}`; }
    }
  }
  return { max, worst };
}

async function steady(page: Page, label: string, parts: Record<string, string>, keys: readonly (keyof Box)[], change: () => Promise<void>) {
  const before = await measure(page, parts);
  await change();
  await settle(page);
  const after = await measure(page, parts);
  const result = drift(before, after, keys);
  console.log(`${label} @${page.viewportSize()!.width}x${page.viewportSize()!.height}: max drift ${result.max.toFixed(2)}px (${result.worst})`);
  expect(result.max, `${label}: ${result.worst}`).toBeLessThan(0.5);
}

/** A click as the user's: no scrolling first (Playwright would scroll a low window's workspace to reach a part). */
const press = (target: ReturnType<Page["locator"]>) => target.evaluate((node) => (node as HTMLElement).click());

const shapeMenu = (page: Page) => page.getByTestId("voicing-loop-shape-menu");
async function openShapeMenu(page: Page) {
  if (await page.getByTestId("voicing-loop-shape-button").getAttribute("aria-expanded") !== "true") {
    await press(page.getByTestId("voicing-loop-shape-button"));
  }
  await expect(shapeMenu(page)).toHaveAttribute("data-presence", "shown");
  await settle(page);
}

for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
  test(`V6: the sources, the shapes and their parts move nothing at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(90_000);
    await steadyOpenLoop(page, width, height);
    const source = (name: string) => page.getByTestId("voicing-loop-source-group").getByRole("radio", { name, exact: true });
    for (const name of ["元MIDI", "カスタム", "自動生成", "元MIDI", "自動生成"]) {
      await steady(page, `V6 出どころ → ${name}`, V6_PARTS, ["top", "height"], () => press(source(name)));
    }
    for (const shape of ["shell", "rootless", "triad", "quartal", "basic", "shell"]) {
      await steady(page, `V6 形 → ${shape}`, V6_PARTS, ["top", "height"], async () => {
        await openShapeMenu(page);
        await press(shapeMenu(page).locator(`[data-shape="${shape}"]`));
      });
    }
    // V14 (N3 の 3): 運指 ON/OFF fades only the finger words; the columns and the keyboard stay.
    const fingering = page.getByRole("button", { name: "運指", exact: true });
    for (const label of ["運指 OFF", "運指 ON"]) await steady(page, `V6 ${label}`, V6_PARTS, ["top", "height"], () => press(fingering));
    // Inside the open menu: the parts, ②'s order and なめらかにつなぐ. The menu stays open and where it is.
    await openShapeMenu(page);
    const menuParts = { ...V6_PARTS, "形 ▼": "[data-testid='voicing-loop-shape-menu']" };
    const toggles: [string, () => Promise<void>][] = [
      ["テンション ON", () => press(shapeMenu(page).getByTestId("voicing-loop-shape-tension"))],
      ["広げる ON", () => press(shapeMenu(page).getByTestId("voicing-loop-shape-spread"))],
      ["テンション OFF", () => press(shapeMenu(page).getByTestId("voicing-loop-shape-tension"))],
      ["広げる OFF", () => press(shapeMenu(page).getByTestId("voicing-loop-shape-spread"))],
      ["なめらかにつなぐ OFF", () => press(shapeMenu(page).getByRole("switch", { name: "進行に合わせてなめらかにつなぐ" }))],
      ["なめらかにつなぐ ON", () => press(shapeMenu(page).getByRole("switch", { name: "進行に合わせてなめらかにつなぐ" }))],
    ];
    for (const [label, change] of toggles) {
      await steady(page, `V6 ${label}`, menuParts, ["left", "top"], change);
      await expect(shapeMenu(page)).toHaveAttribute("data-presence", "shown");
    }
    await press(shapeMenu(page).locator('[data-shape="rootless"]'));
    await openShapeMenu(page);
    for (const order of ["A", "B", "auto"]) {
      await steady(page, `V6 ルートレスの並び → ${order}`, menuParts, ["left", "top"],
        () => press(shapeMenu(page).getByRole("group", { name: "ルートレスの並び" }).locator(`[data-order="${order}"]`)));
      await expect(shapeMenu(page)).toHaveAttribute("data-presence", "shown");
    }
  });

  test(`V6: 保存した音 ⇄ 元MIDI ⇄ 自動生成 move nothing at ${width}x${height}`, async ({ page }) => {
    await steadyOpenLoop(page, width, height, "p527Status=p11-saved");
    const source = (name: string) => page.getByTestId("voicing-loop-source-group").getByRole("radio", { name, exact: true });
    for (const name of ["元MIDI", "保存した音", "自動生成", "保存した音"]) {
      await steady(page, `V6 出どころ → ${name}`, V6_PARTS, ["top", "height"], () => press(source(name)));
    }
  });

  test(`V7: 覚える ⇄ 思い出す keeps the hands' place, the keyboard, the progression and the band at ${width}x${height}`, async ({ page }) => {
    await steadyOpenLoop(page, width, height);
    const learn = page.getByRole("button", { name: "覚える（Voicing表示）" });
    const recall = page.getByRole("button", { name: "思い出す（コード名のみ）" });
    const parts = { ...V6_PARTS, "左右の欄": "[data-testid='voicing-loop-current-hands']" };
    for (let round = 0; round < 2; round += 1) {
      await steady(page, "V7 覚える → 思い出す", parts, ["top", "height"], () => press(recall));
      await expect(page.getByTestId("voicing-loop-current-voicing")).toHaveCount(0);
      await expect(page.getByTestId("voicing-loop-current-recall")).toContainText("思い出して弾く");
      await steady(page, "V7 思い出す → 覚える", parts, ["top", "height"], () => press(learn));
      await expect(page.getByTestId("voicing-loop-current-voicing")).toBeVisible();
    }
  });
}

for (const [width, height] of [[768, 640], [1024, 768], [1440, 900]] as const) {
  test(`V10: 弾き合わせ ON/OFF moves no word of the progress row, no key and no card at ${width}x${height}`, async ({ page }) => {
    await steadyOpenLoop(page, width, height, "p527Status=p533-rules", true);
    const toggle = page.getByRole("button", { name: "弾き合わせ", exact: true });
    const parts = {
      "進行の行": ".lv-vl-timeline-head > *, [data-testid='voicing-loop-status'] > *",
      "凡例": "[data-testid='voicing-loop-keyboard-legend'] > *",
      "試聴": ".lv-vl-legend-row > button",
      "鍵盤": "[data-testid='voicing-loop-detail'] [data-keyboard-event-index]",
      "カード": "[data-testid='voicing-loop-event']",
    };
    for (let round = 0; round < 2; round += 1) {
      await steady(page, "V10 弾き合わせ ON", parts, ["left", "top", "width", "height"], () => press(toggle));
      await expect(page.getByTestId("voicing-loop-play-along-judge")).toBeVisible();
      await expect(page.getByTestId("voicing-loop-play-along-count")).toBeVisible();
      await steady(page, "V10 弾き合わせ OFF", parts, ["left", "top", "width", "height"], () => press(toggle));
      await expect(page.getByTestId("voicing-loop-play-along-judge")).toBeHidden();
      await expect(page.getByTestId("voicing-loop-play-along-count")).toBeHidden();
    }
  });
}
