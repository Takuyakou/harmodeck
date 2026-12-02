import { expect, test, type Page } from "@playwright/test";

/**
 * P26 C12h: a screen change fades in from the new screen's first painted frame; the practice's three screens
 * fade between each other too; a ready app shows no empty or loading frame; reduced motion keeps no fade.
 */

interface Frame {
  readonly label: string;
  readonly opacity: number;
  readonly text: number;
  readonly loading: boolean;
  readonly sample: string;
}

declare global {
  interface Window {
    __c12hFrames?: Frame[];
  }
}

async function startRecorder(page: Page) {
  await page.evaluate(() => {
    window.__c12hFrames = [];
    const tick = () => {
      const main = document.getElementById("main-content");
      if (main) {
        window.__c12hFrames!.push({
          label: main.getAttribute("aria-label") ?? "",
          opacity: Number(getComputedStyle(main).opacity),
          text: (main.textContent ?? "").replace(/\s/g, "").length,
          loading: (main.textContent ?? "").includes("読み込んでいます"),
          sample: (main.textContent ?? "").replace(/\s/g, " ").slice(0, 80),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function frames(page: Page): Promise<Frame[]> {
  return page.evaluate(() => window.__c12hFrames ?? []);
}

const previousLabel = (all: Frame[]) => all[all.length - 1]?.label;

const measured: Array<{ transition: string; firstOpacity: number; firstText: number; frames: number }> = [];

/** Clicks one screen and checks the first frame that carries its label. */
async function switchTo(page: Page, name: string, click: () => Promise<void>) {
  const before = await frames(page);
  const from = previousLabel(before);
  const mark = before.length;
  await click();
  await page.waitForTimeout(340);
  const all = await frames(page);
  const slice = all.slice(mark);
  const changed = slice.filter((frame) => frame.label !== from && frame.text > 0);
  expect(changed.length, `${name}: the new screen was drawn`).toBeGreaterThan(0);
  measured.push({ transition: name, firstOpacity: changed[0]!.opacity, firstText: changed[0]!.text, frames: slice.length });
  expect(changed[0]!.opacity, `${name}: the new screen's first frame`).toBeLessThanOrEqual(0.2);
  expect(slice.filter((frame) => frame.text === 0), `${name}: no empty frame`).toEqual([]);
  expect(slice.filter((frame) => frame.loading).map((frame) => frame.sample), `${name}: no loading frame`).toEqual([]);
}

const nav = (page: Page, target: string) => page.locator(`[data-nav="${target}"]`).click();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("C12h: the first change after two seconds has no empty or loading frame", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2_200);
  await startRecorder(page);
  const before = await frames(page);
  const from = previousLabel(before);
  const mark = before.length;
  await nav(page, "vault");
  await page.waitForTimeout(340);
  const slice = (await frames(page)).slice(mark);
  expect(slice.some((frame) => frame.label !== from)).toBe(true);
  expect(slice.filter((frame) => frame.text === 0)).toEqual([]);
  expect(slice.filter((frame) => frame.loading)).toEqual([]);
});

test("C12h: eight changes across the five screens each start at opacity 0 with content", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2_200);
  await nav(page, "vault");
  await page.waitForTimeout(340);
  await startRecorder(page);

  await switchTo(page, "Vault → 取り込む", () => nav(page, "capture"));
  await switchTo(page, "取り込む → Voicing Loop", () => nav(page, "voicing-loop"));
  await switchTo(page, "Voicing Loop → Chord Dojo", () => nav(page, "chord-dojo"));
  await switchTo(page, "Chord Dojo → Bass Practice", () => nav(page, "bass-practice"));
  await switchTo(page, "Bass Practice → Chord Dojo", () => nav(page, "chord-dojo"));
  await switchTo(page, "Chord Dojo → Voicing Loop", () => nav(page, "voicing-loop"));
  await switchTo(page, "Voicing Loop → 取り込む", () => nav(page, "capture"));
  await switchTo(page, "取り込む → Vault", () => nav(page, "vault"));
  console.log("C12H_FADE", JSON.stringify(measured));
});

test("C12h: prefers-reduced-motion keeps the old screen change, with no fade", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1_200);
  await startRecorder(page);
  const before = await frames(page);
  const from = previousLabel(before);
  const mark = before.length;
  await nav(page, "vault");
  await page.waitForTimeout(340);
  const changed = (await frames(page)).slice(mark).filter((frame) => frame.label !== from);
  expect(changed.length).toBeGreaterThan(0);
  for (const frame of changed) expect(frame.opacity, `reduced motion: ${frame.label}`).toBe(1);
});
