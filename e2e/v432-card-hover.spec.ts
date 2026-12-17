import { expect, test, type Locator, type Page } from "@playwright/test";
import { openDojo } from "./helpers/p12";

/** V432-1 U3 / U7: the Custom Drill list card and the Harmony Lab map card show the hover on an inner ring and the well face. */

const RING = "rgb(183, 206, 172) 0px 0px 0px 1px inset";
const WELL = "rgb(44, 57, 47)";
const STORAGE_PREFIX = "loop-vault:custom-drill-v1:";

const look = (card: Locator) => card.evaluate((el) => {
  const s = getComputedStyle(el);
  const bar = el.querySelector(".hl-bar");
  const after = bar ? getComputedStyle(bar, "::after") : null;
  const mini = el.querySelector(".cd-mini-wrap");
  return { bg: s.backgroundColor, shadow: s.boxShadow, border: s.borderTopColor, transition: s.transitionDuration,
    animation: after?.animationName ?? "none", miniAnimation: mini ? getComputedStyle(mini).animationName : "none", rect: JSON.stringify(el.getBoundingClientRect()) };
});

async function settle(card: Locator) {
  await card.evaluate(async (el) => {
    await document.fonts.ready;
    const animations = document.getAnimations().filter((animation) => {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return target?.contains(el) && animation.effect?.getComputedTiming().iterations !== Infinity;
    });
    await Promise.allSettled(animations.map((animation) => animation.finished));
  });
}

async function openList(page: Page): Promise<Locator> {
  await page.addInitScript((prefix) => {
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
  }, STORAGE_PREFIX);
  await page.goto("/?p12&cdprobe");
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("custom-drill")).toBeVisible();
  const card = page.getByTestId("cd-card-sample-anticipation");
  await expect(card).toBeVisible();
  return card;
}

test("U3 the Custom Drill card: inner ring and well face, the bar's light only with motion allowed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const card = await openList(page);
  await settle(card);
  const before = await look(card);
  expect(before.shadow).not.toContain("inset");
  await card.hover();
  await page.waitForTimeout(400);
  const hovered = await look(card);
  expect(hovered.shadow).toBe(RING);
  expect(hovered.bg).toBe(WELL);
  expect(hovered.border).toBe("rgba(0, 0, 0, 0)");
  expect(hovered.rect).toBe(before.rect);
  // V433-REL: U21 changed this on purpose: the bar's light (lv-cd-bar-sweep) is gone; the card's small staff gets the
  // running line (cd-mini-sweep) instead, and only with motion allowed.
  expect(hovered.animation).toBe("none");
  expect(before.miniAnimation).toBe("none");
  expect(hovered.miniAnimation).toBe("cd-mini-sweep");
  expect(before.transition).toContain("0.15s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  const calm = await look(card);
  expect(calm.shadow).toBe(RING);
  expect(calm.animation).toBe("none");
  expect(calm.miniAnimation).toBe("none");
});

test("U7 the Harmony Lab map card: inner ring and well face; a mastered card keeps its face", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  const card = page.getByTestId("harmony-lab-unit-triad-foundation");
  await settle(card);
  const before = await look(card);
  await card.hover();
  await page.waitForTimeout(400);
  const hovered = await look(card);
  expect(hovered.shadow).toBe(RING);
  expect(hovered.bg).toBe(WELL);
  expect(hovered.rect).toBe(before.rect);
  // R6 eases the ring and face together, without translating the row.
  expect(before.transition).toBe("0.16s, 0.16s");
  // The mastered face is a CSS state: set the attribute on the card (no progress seeding needed for a look test).
  await card.evaluate((el) => el.setAttribute("data-status", "mastered"));
  await page.waitForTimeout(400);
  const mastered = await look(card);
  expect(mastered.shadow).toBe(RING);
  expect(mastered.bg).toBe("rgb(18, 56, 44)");
});

// V432-1 U15 (author's decision): the last-played date overflowed the card.
test("U15 the Custom Drill card shows no last-played date and its foot stays inside the card", async ({ page }) => {
  for (const [width, height] of [[1280, 720], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    const card = await openList(page);
    await expect(page.locator(".cd-card-last")).toHaveCount(0);
    await expect(page.getByTestId("custom-drill")).not.toContainText("最後に弾いた日");
    const fit = await page.locator(".cd-card").evaluateAll((cards) => cards.map((el) => {
      const box = el.getBoundingClientRect();
      const foot = el.querySelector(".cd-card-foot")!.getBoundingClientRect();
      const rung = el.querySelector(".cd-card-rung")!.getBoundingClientRect();
      return { insideRight: foot.right <= box.right + 0.5 && rung.right <= box.right + 0.5, oneLine: foot.height < 30 };
    }));
    expect(fit.length).toBeGreaterThan(0);
    for (const one of fit) expect(one).toEqual({ insideRight: true, oneLine: true });
    await card.screenshot({ path: `p89-generated/v432-run/u15-card-${width}x${height}.png` });
  }
});
