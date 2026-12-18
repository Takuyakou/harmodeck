import { openHarmonyWarmupProgress } from "./helpers/harmonyLabProgress";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { TEN_TRIAD_KEYS, tenTriadsForKey } from "../src/domain/harmonyLab/tenTriads";
import type { HarmonyKey } from "../src/domain/harmonyLab/types";
import { harmonyKeyName } from "../src/domain/harmonyLab/spelling";
import { cofStep1Guide, cofStep2Chords, cofStep3Cadence, startCofSession } from "../src/domain/harmonyLab/circleOfFifths";

const SHOTS = "p89-generated/V440-U1";
const emit = (page: Page, notes: number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes, on });

async function openDaily(page: Page) {
  await openDojo(page);
  await expect(page.getByTestId("dojo-daily")).toBeVisible();
}

async function playArpeggio(page: Page, key: HarmonyKey) {
  await page.getByRole("radio", { name: "1往復" }).click();
  for (const triad of tenTriadsForKey(key)) {
    for (const index of [0, 1, 2, 3, 2, 1]) {
      await emit(page, [triad.notes[index]!]);
      await page.waitForTimeout(14);
      await emit(page, [triad.notes[index]!], false);
      await page.waitForTimeout(14);
    }
  }
}

async function playBothChord(page: Page, key: HarmonyKey) {
  for (const triad of tenTriadsForKey(key)) {
    const notes = [...triad.notes.map((note) => note - 24), ...triad.notes];
    await emit(page, notes);
    await page.waitForTimeout(180);
    await emit(page, notes, false);
    await page.waitForTimeout(100);
  }
}

async function stageRects(page: Page) {
  // Measure the settled row, after the intentional 8px entrance transform.
  await page.locator(".tt-cards").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));
  return page.evaluate(() => [".tt-head", ".tt-head-row", ".tt-row", ".tt-cards", ".tt-now, .tt-clear", ".tt-keyboard"].map((selector) => {
    const rect = document.querySelector(selector)!.getBoundingClientRect();
    return [selector, Math.round(rect.y * 10) / 10, Math.round(rect.height * 10) / 10];
  }));
}

test("V440 U1: menu and practice at three widths", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await expect(page.getByTestId("harmony-lab-map-ten-triads")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-map-cof")).toBeVisible();
  await expect(page.getByRole("button", { name: "続きから", exact: true })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/menu-1280.png` });
  await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
  await expect(page.getByTestId("ten-triad-warmup")).toBeVisible();
  await expect(page.getByTestId("tt-total")).toHaveCount(0);
  await expect(page.getByTestId("tt-today")).toHaveCount(0);
  await expect(page.getByTestId("tt-clear-band")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "自動で次へ", exact: true })).toHaveCount(0);
  await expect(page.locator(".tt-card-fn")).toHaveCount(0);
  await expect(page.locator("[data-answer-marker]")).toHaveCount(0);
  await expect(page.locator(".tt-card-degree")).toHaveText(["Ⅰ", "Ⅰm", "Ⅳ", "Ⅳm", "Ⅵm", "♭Ⅵ", "Ⅰdim", "Ⅰaug", "Ⅵdim", "♯Ⅳdim"]);
  const cardLayout = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="tt-card-0"]')!;
    const top = card.querySelector<HTMLElement>(".tt-card-top")!;
    const degreeEl = top.querySelector<HTMLElement>(".tt-card-degree")!;
    const degree = degreeEl.getBoundingClientRect();
    const inv = top.querySelector<HTMLElement>(".tt-card-inv")!.getBoundingClientRect();
    return {
      degreeColor: getComputedStyle(degreeEl).color,
      topLine: getComputedStyle(card).borderTopColor,
      degreeLeft: degree.x,
      invLeft: inv.x,
      invRight: inv.right,
      cardRight: card.getBoundingClientRect().right,
      noneColor: getComputedStyle(document.querySelector<HTMLElement>('[data-testid="tt-card-1"] .tt-card-degree')!).color,
    };
  });
  expect(cardLayout.topLine).toBe("rgb(242, 193, 78)");
  expect(cardLayout.degreeColor).toBe("rgb(242, 193, 78)");
  expect(cardLayout.noneColor).not.toBe(cardLayout.degreeColor);
  expect(cardLayout.invLeft).toBeGreaterThan(cardLayout.degreeLeft);
  expect(cardLayout.cardRight - cardLayout.invRight).toBeLessThan(12);
  const row = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>(".tt-card")];
    return cards.map((card) => {
      const rect = card.getBoundingClientRect();
      const name = card.querySelector<HTMLElement>("b")!;
      const frame = card.querySelector<HTMLElement>(".tt-frame")!;
      return { width: rect.width, x: rect.x, right: rect.right, y: rect.y, font: getComputedStyle(name).fontSize, frame: frame.getBoundingClientRect().width, clipped: name.scrollWidth > name.clientWidth + 1 };
    });
  });
  expect(row).toHaveLength(10);
  expect(Math.min(...row.map((card) => card.width))).toBeGreaterThanOrEqual(90);
  expect(Math.max(...row.map((card) => card.width)) - Math.min(...row.map((card) => card.width))).toBeLessThanOrEqual(1);
  expect(new Set(row.map((card) => Math.round(card.y))).size).toBe(1);
  expect(row.slice(1).map((card, index) => Math.round(card.x - row[index]!.right))).toEqual(Array(9).fill(6));
  expect(row.every((card) => card.font === "15px")).toBe(true);
  expect(row.every((card) => card.frame >= 70)).toBe(true);
  expect(row.every((card) => !card.clipped)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/practice-1280.png` });
  const fingering = page.getByTestId("tt-fingering");
  const fingeringWidth = (await fingering.boundingBox())!.width;
  await expect(fingering).toHaveText("運指 ON");
  await fingering.click();
  await expect(fingering).toHaveText("運指 OFF");
  expect((await fingering.boundingBox())!.width).toBe(fingeringWidth);
  await fingering.click();
  const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
  expect(scrolls).toBe(false);
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/practice-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-daily")).toBeVisible();
  const legends = await page.locator(".daily-item .hl-legend").evaluateAll((items) => items.map((item) => ({ gap: getComputedStyle(item).columnGap, justify: getComputedStyle(item).justifyContent })));
  expect(legends).toHaveLength(3);
  expect(legends.every((legend) => legend.gap === "12px" && (legend.justify === "flex-start" || legend.justify === "flow-start"))).toBe(true);
  for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/menu-${width}.png` });
  }
  expect(await page.locator("button button").count()).toBe(0);
});

test("V440 U1 FIX: the miss badge goes with the keys, the words stay until the right note", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  const borderBefore = await page.getByTestId("tt-now").evaluate((element) => getComputedStyle(element).borderColor);
  await emit(page, [61]);
  await page.waitForTimeout(80);
  await expect(page.getByTestId("tt-now")).toHaveAttribute("data-miss", "true");
  await expect(page.getByTestId("tt-card-0")).toHaveAttribute("data-miss", "true");
  await expect(page.locator(".tt-miss .hl-feedback-badge")).toHaveText("もう一度");
  await expect(page.locator(".tt-miss .tt-tip")).toHaveText("右手で C4 を弾きます");
  expect(await page.getByTestId("tt-now").evaluate((element) => getComputedStyle(element).borderColor)).toBe(borderBefore);
  expect(await page.locator(".tt-miss .tt-tip").evaluate((element) => getComputedStyle(element).color)).not.toBe("rgb(242, 193, 78)");
  await page.screenshot({ path: `${SHOTS}/miss-held-1280.png` });
  await emit(page, [61], false);
  await expect(page.getByTestId("tt-now")).not.toHaveAttribute("data-miss", "true");
  await expect(page.locator(".tt-miss .hl-feedback-badge")).toHaveCount(0);
  await expect(page.locator(".tt-miss .tt-tip")).toHaveText("右手で C4 を弾きます");
  await page.screenshot({ path: `${SHOTS}/miss-released-1280.png` });
  await emit(page, [60]);
  await page.waitForTimeout(80);
  await expect(page.getByTestId("tt-now")).not.toHaveClass(/tt-now-wrong/);
  await expect(page.getByTestId("tt-card-0")).not.toHaveAttribute("data-miss", "true");
  await expect(page.locator(".tt-miss")).toHaveCount(0);
  await emit(page, [60], false);
});

test("V440 U1 FIX: the hand brackets sit over the four keys and move with the key", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
  const read = () => page.evaluate(() => {
    const left = document.querySelector<HTMLElement>(".tt-bracket-lines span[data-hand='left']")!;
    const right = document.querySelector<HTMLElement>(".tt-bracket-lines span[data-hand='right']")!;
    return {
      left: { left: left.style.left, width: left.style.width, label: left.textContent },
      right: { left: right.style.left, width: right.style.width, label: right.textContent },
    };
  });
  const c = await read();
  expect(c.left.label).toBe("左手の枠 5–1");
  expect(c.right.label).toBe("右手の枠 1–5");
  await page.getByTestId("tt-key-5").click();
  const f = await read();
  expect(f.left.left).not.toBe(c.left.left);
  expect(f.right.left).not.toBe(c.right.left);
  await page.screenshot({ path: `${SHOTS}/brackets-1280.png` });
});

test("V440 U1: first key clears on 60 right-hand notes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  const before = await stageRects(page);
  await playArpeggio(page, 0);
  await expect(page.getByTestId("tt-clear-band")).toContainText("完走");
  await expect(page.getByTestId("tt-key-0")).toHaveAttribute("data-c", "true");
  expect(await stageRects(page)).toEqual(before);
  await page.screenshot({ path: `${SHOTS}/complete-band-1280.png` });
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-daily")).toBeVisible();
  await expect(page.getByTestId("map-tt-key-0")).toContainText("◎");
  await expect(page.getByTestId("harmony-lab-map-ten-triads-card")).toContainText("クリア 1 回");
});

test("V440 U1: both hands clear a chord lap on eight distinct keys", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
  await page.getByRole("radio", { name: "和音押し", exact: true }).click();
  await expect(page.getByTestId("tt-inputs")).toContainText("/ 10");
  await playBothChord(page, 0);
  await expect(page.getByTestId("tt-clear-band")).toContainText("完走");
});

test("V440 U1: 5度圏 11 -> 12 shows 12 finished keys and 228 inputs, then restores focus", async ({ page }) => {
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const circleOfFifthsKeys = Object.fromEntries(Array.from({ length: 11 }, (_, key) => [String(key), { count: 1, lastPracticedAt: at, lastSessionId: `seed-${key}` }]));
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 3, version: 1, contentVersion: 1, revision: 1,
      units: {}, circleOfFifthsKeys, tenTriadKeys: {},
    }));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await openHarmonyWarmupProgress(page, "cof");
  await page.getByTestId("map-cof-key-11").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  const restart = page.getByTestId("cof-step1-restart");
  await restart.focus();
  await expect(restart).toBeFocused();
  for (const note of cofStep1Guide(startCofSession(11, "e2e"))) {
    await emit(page, [note]);
    await page.waitForTimeout(60);
    await emit(page, [note], false);
    await page.waitForTimeout(60);
  }
  for (const chord of [...cofStep2Chords(11), ...cofStep3Cadence(11)]) {
    await emit(page, [...chord.expectedVoicing]);
    await page.waitForTimeout(140);
    await emit(page, [...chord.expectedVoicing], false);
    await page.waitForTimeout(110);
  }
  await expect(page.getByTestId("warmup-complete-count")).toBeVisible();
  await expect(page.getByTestId("warmup-complete-count")).toHaveText("228", { timeout: 5_000 });
  const dialog = page.getByRole("dialog", { name: /12 キー.*コンプリート/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("cof-completed-keys").getByRole("listitem")).toHaveText(
    ["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"],
  );
  await expect(dialog).toContainText("3 ステップ × 12 キー");
  await expect(dialog.getByTestId("warmup-back")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0);
  await expect(page.locator("[data-modal-backdrop]")).toHaveCount(0);
  await expect(restart).toBeFocused();
  await restart.click();
  for (const note of cofStep1Guide(startCofSession(11, "e2e"))) {
    await emit(page, [note]);
    await page.waitForTimeout(40);
    await emit(page, [note], false);
    await page.waitForTimeout(40);
  }
  for (const chord of [...cofStep2Chords(11), ...cofStep3Cadence(11)]) {
    await emit(page, [...chord.expectedVoicing]);
    await page.waitForTimeout(120);
    await emit(page, [...chord.expectedVoicing], false);
    await page.waitForTimeout(90);
  }
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0, { timeout: 2_000 });
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-daily")).toBeVisible();
});

test("V440 U1: 10 triads 11 -> 12 opens the complete dialog", async ({ page }) => {
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const tenTriadKeys = Object.fromEntries(Array.from({ length: 11 }, (_, key) => [String(key), { count: 1, lastPracticedAt: at, lastSessionId: `seed-${key}` }]));
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 3, version: 1, contentVersion: 1, revision: 1,
      units: {}, circleOfFifthsKeys: {}, tenTriadKeys,
    }));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await openHarmonyWarmupProgress(page, "tt");
  await page.getByTestId("map-tt-key-11").click();
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await playArpeggio(page, 11);
  await expect(page.getByTestId("warmup-complete-count")).toBeVisible();
  await expect(page.getByTestId("warmup-complete-count")).toHaveText("120", { timeout: 5_000 });
  const completion = page.getByRole("dialog", { name: /12 キー.*コンプリート/ });
  await expect(completion.getByTestId("ten-triads-completed-keys").getByRole("listitem")).toHaveText(TEN_TRIAD_KEYS.map(key => harmonyKeyName(key)));
  await expect(completion).toContainText("10 の形 × 12 キー");
  await expect(completion.getByTestId("warmup-back")).toBeFocused();
  await page.screenshot({ path: `${SHOTS}/complete-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/complete-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0);
  await page.getByTestId("tt-key-11").click();
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await playArpeggio(page, 11);
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0, { timeout: 2_000 });
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-daily")).toBeVisible();
});

test("V440 U1: もう 1 周する returns to the first key of the order", async ({ page }) => {
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const tenTriadKeys = Object.fromEntries(Array.from({ length: 11 }, (_, key) => [String(key), { count: 1, lastPracticedAt: at, lastSessionId: `seed-${key}` }]));
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 3, version: 1, contentVersion: 1, revision: 1,
      units: {}, circleOfFifthsKeys: {}, tenTriadKeys,
    }));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await openHarmonyWarmupProgress(page, "tt");
  await page.getByTestId("map-tt-key-11").click();
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await playArpeggio(page, 11);
  await expect(page.getByTestId("warmup-complete-count")).toBeVisible();
  await page.getByTestId("warmup-again").click();
  await expect(page.getByTestId("ten-triad-warmup")).toHaveAttribute("data-key", "0");
});

test("V440 U1: reduced motion shows no confetti and starts at 120", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const tenTriadKeys = Object.fromEntries(Array.from({ length: 11 }, (_, key) => [String(key), { count: 1, lastPracticedAt: at, lastSessionId: `seed-${key}` }]));
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 3, version: 1, contentVersion: 1, revision: 1,
      units: {}, circleOfFifthsKeys: {}, tenTriadKeys,
    }));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDaily(page);
  await openHarmonyWarmupProgress(page, "tt");
  await page.getByTestId("map-tt-key-11").click();
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await playArpeggio(page, 11);
  await expect(page.getByTestId("warmup-complete-count")).toHaveText("120");
  expect(await page.locator(".tt-confetti").count()).toBe(0);
});

test("R6 Paper ten-triad degrees keep their musical roles readable at both approved sizes", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await page.setViewportSize({width:1440,height:900});
  await openDaily(page);
  await page.getByTestId("harmony-lab-map-ten-triads").click({position:{x:18,y:18}});
  await expect(page.locator(".tt-card-degree")).toHaveText(["Ⅰ","Ⅰm","Ⅳ","Ⅳm","Ⅵm","♭Ⅵ","Ⅰdim","Ⅰaug","Ⅵdim","♯Ⅳdim"]);
  for (const [width,height] of [[1440,900],[768,640]] as const) {
    await page.setViewportSize({width,height});
    const record=await page.locator(".tt-card-degree").evaluateAll(degrees=>{
      const context=document.createElement("canvas").getContext("2d")!;
      const pixel=(color:string)=>{
        context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);
        return context.getImageData(0,0,1,1).data;
      };
      const light=(values:Uint8ClampedArray)=>[.2126,.7152,.0722].reduce((n,k,i)=>{
        const x=values[i]!/255;
        return n+k*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
      },0);
      return degrees.map(degree=>{
        const card=degree.closest(".tt-card")!;
        const ink=light(pixel(getComputedStyle(degree).color)),bg=light(pixel(getComputedStyle(card).backgroundColor));
        const rect=degree.getBoundingClientRect(), bounds=card.getBoundingClientRect();
        return {role:card.getAttribute("data-role"),contrast:(Math.max(ink,bg)+.05)/(Math.min(ink,bg)+.05),
         fit:rect.left>=bounds.left-1&&rect.right<=bounds.right+1&&rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1&&rect.bottom<=innerHeight};
      });
    });
    expect(new Set(record.map(r=>r.role)).size).toBeGreaterThan(3);
    expect(record.filter(r=>r.contrast<4.5 || !r.fit)).toEqual([]);
  }
});

for (const [width, height] of [[1280, 720], [1440, 900]] as const) {
  test("two passes: all key frames and twelve steps fit at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openDaily(page);
    await page.getByTestId("harmony-lab-map-ten-triads").click({ position: { x: 12, y: 12 } });
    await expect(page.getByRole("radio", { name: "2往復" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("tt-inputs")).toContainText("0 / 120");
    const before = await stageRects(page);
    for (const key of TEN_TRIAD_KEYS) {
      await page.getByTestId("tt-key-" + key).click();
      await expect(page.getByTestId("ten-triad-warmup")).toHaveAttribute("data-key", String(key));
      await expect(page.locator(".wu-note")).toHaveCount(12);
      const metrics = await page.evaluate(() => {
        const row = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
        const fits = (nodes: HTMLElement[]) => {
          const bounds = nodes[0]!.parentElement!.getBoundingClientRect();
          return nodes.length === 12 && nodes.every(node => {
            const r = node.getBoundingClientRect();
            return r.left >= bounds.left - 1 && r.right <= bounds.right + 1 && r.width > 0
              && Math.abs(r.top - nodes[0]!.getBoundingClientRect().top) < 1;
          });
        };
        const [left, right] = row(".tt-bracket-lines span[data-hand]").map(el => el.getBoundingClientRect());
        return {
          dots: row(".tt-dots").filter(dots => fits(Array.from(dots.querySelectorAll("i")))).length,
          phrase: fits(row(".wu-note")),
          frames: left!.left >= 0 && left!.right < right!.left && right!.right <= innerWidth + 1,
          fingers: row(".tt-keyboard [data-midi-note]:has([data-finger-label])").map(el => Number(el.dataset.midiNote)).sort((a,b) => a-b),
          bottom: row(".tt-keyboard")[0]!.getBoundingClientRect().bottom,
        };
      });
      expect(metrics.dots).toBe(10);
      expect(metrics.phrase).toBe(true);
      expect(metrics.frames).toBe(true);
      expect(metrics.fingers).toEqual([36,40,43,48,60,64,67,72].map(n => n + key));
      expect(metrics.bottom).toBeLessThanOrEqual(height + 1);
      expect(await stageRects(page)).toEqual(before);
    }
    await page.getByTestId("tt-key-0").click();
    await emit(page, [36, 60]);
    await expect(page.getByTestId("tt-inputs")).toContainText("1 / 120");
    await emit(page, [36, 60], false);
    expect(await stageRects(page)).toEqual(before);
  });
}
