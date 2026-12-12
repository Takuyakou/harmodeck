import { expect, test, type Locator, type Page } from "@playwright/test";
import { analyzeCurrentMidi, chooseFirstCandidate, loadMidiForPreAnalysis, openApp, saveChosenRange } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";
import { openDojo } from "./helpers/p12";

// V432-1 U13 (author's decision): every button filled with a colour hovers like Custom Drill's 「＋ 新しく作る」 —
// the dark raised face, the button's own colour kept as the frame, light text.

const TEAL = "rgb(66, 216, 198)";
const PURPLE = "rgb(167, 156, 255)";
const GOLD = "rgb(242, 193, 78)";
const HOVER_BG = "rgb(22, 35, 56)";
const HOVER_TEXT = "rgb(242, 246, 252)";
const SHOTS = "p89-generated/v432-run";

type Found = { id: string; name: string; fill: string };

/** Tags every visible, enabled, on-top button whose face is filled with the teal, the Bass purple or the amber. */
const tagFilled = (page: Page) => page.evaluate(([teal, purple, gold]) => {
  const out: { id: string; name: string; fill: string }[] = [];
  document.querySelectorAll<HTMLElement>("[data-u13]").forEach((el) => el.removeAttribute("data-u13"));
  document.querySelectorAll<HTMLButtonElement>("button").forEach((el, index) => {
    if (el.disabled) return;
    // Selected toggles are a state, not an action (left as they are).
    if (el.matches("[aria-pressed='true'], [aria-checked='true'], [aria-selected='true'], [data-stopping='true']")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
    const s = getComputedStyle(el);
    const fill = s.backgroundImage.includes("rgb(82, 227, 209)") ? teal : s.backgroundColor;
    if (![teal, purple, gold].includes(fill)) return;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(top === el || el.contains(top))) return;
    el.setAttribute("data-u13", String(index));
    out.push({ id: String(index), name: `${el.className} 「${(el.textContent ?? "").trim().slice(0, 16)}」`, fill });
  });
  return out;
}, [TEAL, PURPLE, GOLD]);

const face = (button: Locator) => button.evaluate((el) => {
  const s = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const icon = el.querySelector("svg");
  return { bg: s.backgroundColor, image: s.backgroundImage, text: s.color, borderWidth: parseFloat(s.borderTopWidth),
    border: s.borderTopColor, shadow: s.boxShadow, filter: s.filter, transition: s.transitionDuration,
    icon: icon ? getComputedStyle(icon).color : null, size: `${r.width}x${r.height}` };
});

/** Waits for the window-open motions and colour transitions that are running (never the endless ones). */
const settle = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
  .map((animation) => animation.finished.catch(() => undefined))));

/** Hovers each filled button and returns what does not follow the rule. */
async function sweep(page: Page, screen: string, minimum = 1): Promise<Found[]> {
  await page.mouse.move(1, 1);
  await settle(page);
  const found = await tagFilled(page);
  expect(found.length, `${screen}: filled buttons on the screen`).toBeGreaterThanOrEqual(minimum);
  const wrong: string[] = [];
  for (const item of found) {
    const button = page.locator(`[data-u13="${item.id}"]`);
    const before = await face(button);
    await button.hover();
    await page.waitForTimeout(260);
    const after = await face(button);
    const ring = `${item.fill} 0px 0px 0px 1px inset`;
    const framed = after.borderWidth >= 1 ? after.border === item.fill && after.shadow === "none" : after.shadow === ring;
    const ok = after.bg === HOVER_BG && after.image === "none" && after.text === HOVER_TEXT && framed
      && after.filter === "none" && after.size === before.size && before.transition.split(", ").includes("0.15s")
      && (after.icon === null || after.icon === HOVER_TEXT);
    if (!ok) wrong.push(`${item.name}: ${JSON.stringify({ before, after })}`);
    await page.mouse.move(1, 1);
    await page.waitForTimeout(200);
  }
  console.log(`[U13] ${screen}: ${found.map((item) => item.name).join(" / ")}`);
  expect(wrong, `${screen}: filled buttons whose hover is not the shared look`).toEqual([]);
  return found;
}

test("U13 capture, home, Vault, Voicing Loop and the confirm window: filled buttons hover with the shared look", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 3 }), "u13.mid");
  await sweep(page, "capture");
  await analyzeCurrentMidi(page);
  await chooseFirstCandidate(page);
  await saveChosenRange(page, "U13 hover");
  await page.locator('[data-nav="home"]').click();
  await expect(page.locator(".lv-home-loop-play")).toBeVisible();
  const home = await sweep(page, "home");
  expect(home.some((item) => item.name.includes("lv-home-loop-play"))).toBe(true);
  // The look with the pointer on it (teal).
  await page.locator(".lv-home-loop-play").hover();
  await page.waitForTimeout(260);
  await page.locator(".lv-home-loop").first().screenshot({ path: `${SHOTS}/u13-hover-teal-home-loop.png` }).catch(() => undefined);
  await page.mouse.move(1, 1);

  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-vault-row").first()).toBeVisible();
  await sweep(page, "vault", 0);

  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-transport")).toBeVisible();
  const loop = await sweep(page, "voicing-loop");
  expect(loop.some((item) => item.name.includes("lv-transport-primary"))).toBe(true);
  await page.locator('[data-nav="vault"]').click();
  await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
  if (await page.getByTestId("progression-memo-add").isVisible()) await page.getByTestId("progression-memo-add").click();
  await page.getByLabel("メモ", { exact: true }).fill("U13 leave");
  await page.getByLabel("メモ", { exact: true }).blur();
  await page.locator(".lv-progression-back").click();
  const dialog = page.locator("[role='dialog']").filter({ has: page.locator(".lv-confirm-title") });
  await expect(dialog).toBeVisible();
  const inDialog = await sweep(page, "confirm window");
  expect(inDialog.some((item) => item.name.includes("lv-dlg-primary"))).toBe(true);
});

test("U13 Chord Dojo home, the guide map (teal and amber), Harmony Lab and Custom Drill", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  await sweep(page, "chord-dojo home");

  await page.locator('[data-focus-key="home:guide:open"]').click();
  await expect(page.getByTestId("course-map")).toBeVisible();
  const go = page.getByTestId("course-map-go");
  await expect(go).toBeVisible();
  await sweep(page, "guide map (teal)");
  // The amber 「別の日の確認を始める」 is the same button in its due state: give it the class for a look test.
  await go.evaluate((el) => el.setAttribute("class", "gc-btn gc-btn-warn gc-btn-lg"));
  const amber = await sweep(page, "guide map (amber)");
  expect(amber.some((item) => item.fill === GOLD)).toBe(true);
  await go.hover();
  await page.waitForTimeout(260);
  await go.screenshot({ path: `${SHOTS}/u13-hover-amber-course-map-go.png` });
  await page.mouse.move(1, 1);

  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  // V440-REL: V440-U2 §3.3 changed this on purpose: the 今日の1キー button is gone and the whole 5度圏 day card is the
  // button. On hover it lightens to --lv-well-hover and draws a 1px inner line in its own colour; its border stays.
  const cof = page.getByTestId("harmony-lab-map-cof");
  const cofCard = page.getByTestId("harmony-lab-map-cof-card");
  const resting = await face(cofCard);
  await cof.hover();
  await page.waitForTimeout(260);
  const hovered = await face(cofCard);
  expect(hovered.bg).toBe("rgb(20, 33, 48)");
  expect(hovered.shadow).toContain("rgb(155, 225, 93)");
  expect(hovered.shadow).toContain("inset");
  expect(hovered.border).toBe(resting.border);
  // The filled 「始める」 of 今日の復習 only shows with due units: the same markup for a look test.
  await page.getByTestId("harmony-lab-map").evaluate((map) => {
    const row = document.createElement("div");
    row.className = "hl-map-today";
    row.innerHTML = '<button type="button" class="hl-primary">始める</button>';
    map.prepend(row);
  });
  const lab = await sweep(page, "harmony lab map");
  expect(lab.some((item) => item.name.includes("hl-primary"))).toBe(true);

  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("custom-drill")).toBeVisible();
  const drill = await sweep(page, "custom drill list");
  expect(drill.some((item) => item.name.includes("cd-new"))).toBe(true);
  await page.getByTestId("cd-new").hover();
  await page.waitForTimeout(260);
  await page.getByTestId("cd-new").screenshot({ path: `${SHOTS}/u13-hover-teal-cd-new.png` });
});

test("U13 Bass Practice: the purple 続ける keeps a purple frame; the stage's filled buttons follow the rule", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible();
  await page.locator("[data-testid='bass-home-card'][data-mode='degree']").click();
  const view = page.getByTestId("degree-echo-view");
  await expect(view).toBeVisible();
  await sweep(page, "bass practice stage");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 10_000 });
  await view.getByTestId("degree-play-without-take").click();
  await expect(view).toHaveAttribute("data-stage-step", "1");
  await sweep(page, "bass practice stage (弾く)");
  await view.getByTestId("degree-show-answer").click();
  await expect(view).toHaveAttribute("data-practice-state", "review", { timeout: 10_000 });
  await view.locator("[data-review-rating='good']").click();
  await view.getByTestId("degree-next").click();
  await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
  await expect(page.getByTestId("bass-home-resume")).toBeVisible();
  const home = await sweep(page, "bass practice home");
  expect(home.some((item) => item.fill === PURPLE)).toBe(true);
  const resume = page.getByTestId("bass-home-resume-open");
  await resume.hover();
  await page.waitForTimeout(260);
  expect((await face(resume)).border).toBe(PURPLE);
  await page.getByTestId("bass-home-resume").screenshot({ path: `${SHOTS}/u13-hover-purple-bass-resume.png` });
});

for (const kind of ["tt", "lp"]) {
  test("U13 " + kind + " model button stays above the keyboard and uses the shared hover", async ({ page }) => {
    await openDojo(page);
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId(kind === "tt" ? "map-tt-key-0" : "map-lp-pair-0").click();
    const button = page.locator("." + kind + "-keyboard-head .hl-model");
    await expect(button).toHaveAccessibleName("お手本を聴く");
    const actions = await sweep(page, kind + " practice");
    expect(actions.some(item => item.name.includes("お手本を聴く"))).toBe(true);
    const model = (await button.boundingBox())!;
    const keyboard = (await page.locator("[data-key-bed]").boundingBox())!;
    expect(model.y + model.height).toBeLessThanOrEqual(keyboard.y);
    expect(model.x + model.width).toBeCloseTo(keyboard.x + keyboard.width, 0);
  });
}
