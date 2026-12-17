import { openHarmonyWarmupProgress } from "./helpers/harmonyLabProgress";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

async function open(page: Page, kind: "tt" | "lp" = "tt") {
  await openDojo(page);
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await enterWarmup(page, kind);
}

async function enterWarmup(page: Page, kind: "tt" | "lp") {
  await openHarmonyWarmupProgress(page, kind === "tt" ? "tt" : "lp");
  await page.getByTestId(kind === "tt" ? "map-tt-key-0" : "map-lp-pair-0").click();
  const header = page.locator("." + kind + "-head");
  await expect(header.getByRole("heading", { level: 1 })).toHaveText(kind === "tt" ? "10トライアドウォームアップ" : "24調ループ");
  await expect(header.getByRole("button", { name: /10トライアドウォームアップ|24調ループ/ })).toHaveCount(0);
}

async function returnToMap(page: Page) {
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

async function advance(page: Page, offset = 0) {
  for (const on of [true, false]) {
    await page.evaluate(({ on, offset }) => (window as typeof window & { __p12Midi: MidiControl })
      .__p12Midi.emit([48 + offset, 60 + offset], on), { on, offset });
  }
}

test("both warm-ups put the keyboard at the same height and keep their controls accessible", async ({ page }) => {
  await open(page);
  for (const [width, height] of [[1280, 720], [1280, 800], [1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    const readLayout = async () => {
      const keyboard = page.locator("[data-key-bed] [role=region] svg").last();
      await expect(keyboard).toBeVisible();
      await expect.poll(() => page.locator("#main-content").evaluate(main =>
        Math.max(main.scrollHeight - main.clientHeight, main.scrollWidth - main.clientWidth))).toBeLessThanOrEqual(1);
      const box = await keyboard.boundingBox();
      expect(box!.y + box!.height).toBeLessThan(height);
      return Math.round(box!.y);
    };
    const y = await readLayout();
    await returnToMap(page);
    await enterWarmup(page, "lp");
    await expect(page.locator(".lp-modenote")).toHaveText("まわす · 止まらずに次の調へ");
    await expect(page.getByTestId("loop24-view")).toBeVisible();
    expect(await readLayout()).toBe(y);
    await expect(page.locator(".lp-contour polyline")).toHaveCount(8);
    await returnToMap(page);
    await enterWarmup(page, "tt");
    await expect(page.getByTestId("ten-triad-warmup")).toBeVisible();
  }
});

for (const kind of ["tt", "lp"] as const) {
  test(kind + " keeps the practice controls visible as MIDI advances the phrase", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, kind);
    const key = page.getByTestId(kind + "-key-0");
    await expect(key).toBeVisible();
    const now = page.locator(".wu-note[data-state=now]");
    await expect(page.getByRole("button", { name: /集中表示|通常表示/ })).toHaveCount(0);
    await expect(now.locator("strong")).toHaveText("C");
    await expect(now.locator("[data-hand]")).toHaveText(["1", "5"]);
    await advance(page);
    await expect(now.locator("strong")).toHaveText(kind === "tt" ? "E" : "D");
    await expect(now.locator("[data-hand]")).toHaveText(["2", kind === "tt" ? "3" : "4"]);
    await expect(key).toBeVisible();
    await expect(page.getByTestId(kind + "-inputs")).toContainText("1 /");
    await page.getByTestId(kind + "-fingering").click();
    await expect(page.locator(".wu-phrase [data-hand]")).toHaveCount(0);
    if (kind === "lp") {
      await page.getByTestId("lp-guide").click();
      await expect(page.locator(".wu-next, .lp-contour polyline")).toHaveCount(0);
      await expect(page.locator(".wu-note strong")).toHaveText(["·", "·", "·", "·"]);
    } else {
      await page.getByRole("radio", { name: "2往復" }).click();
      await expect(page.locator(".wu-note")).toHaveCount(12);
      await page.getByRole("radio", { name: "和音押し" }).click();
      await expect(now).toHaveCount(4);
    }
  });
}

for (const kind of ["tt", "lp"] as const) {
  test(kind + " moves straight between previews and returns to the unfinished practice note", async ({ page }) => {
    await open(page, kind);
    const tt = kind === "tt";
    const cards = page.locator("." + kind + "-card");
    const active = tt ? "data-active" : "data-current";
    const offsets = tt ? [0, 4, 7, 12, 7, 4, 0] : [0, 2, 4, 0, 2];
    for (const offset of offsets) await advance(page, offset);
    const progress = page.getByTestId(kind + "-inputs");
    await expect(progress).toContainText(offsets.length + " /");
    await expect(cards.nth(1)).toHaveAttribute(active, "true");
    const now = page.locator(".wu-note[data-state=now] strong");
    const before = await now.textContent();
    await cards.nth(4).click();
    await expect(page.locator("[data-model] [data-next-guide]")).toHaveCount(2);
    // Check the first painted frames as well as the eventual audio-driven state.
    const frames = await cards.nth(6).evaluate(async (button, attr) => {
      (button as HTMLButtonElement).click();
      const result = [];
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame);
        result.push(button.hasAttribute(attr));
      }
      return result;
    }, active);
    expect(frames).toEqual(Array(6).fill(true));
    await expect(cards.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(cards.nth(6)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("." + kind + "-card[data-done]")).toHaveCount(1);
    await expect(page.locator(".wu-next")).toContainText("練習位置");
    await cards.nth(6).click();
    await expect(page.locator(".wu[data-preview]")).toHaveCount(0);
    await expect(cards.nth(1)).toHaveAttribute(active, "true");
    await expect(now).toHaveText(before!);
    // A completed card must still light its sounding notes and end on its own.
    await cards.first().click();
    await expect(cards.first()).toHaveAttribute("data-done", "true");
    await expect(cards.first().locator(tt ? ".tt-frame [data-sounding]" : ".lp-contour [data-state=current]")).toHaveCount(1);
    await expect(page.locator(".wu[data-preview]")).toHaveCount(0);
    await expect(progress).toContainText(offsets.length + " /");
    await expect(now).toHaveText(before!);
  });
}

test("card previews respect two passes, simultaneous chords and hidden loop guides", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("tt-card-2");
  await page.getByRole("radio", { name: "2往復" }).click();
  await card.click();
  await expect(card.locator(".tt-dots [data-on]")).toHaveCount(12);
  await expect(page.locator(".wu[data-preview]")).toHaveCount(0);
  await page.getByRole("radio", { name: "和音押し" }).click();
  await card.click();
  await expect(page.locator("[data-model] [data-next-guide]")).toHaveCount(7);
  await expect(page.locator(".wu-note[data-state=now]")).toHaveCount(4);
  await returnToMap(page);
  await enterWarmup(page, "lp");
  await page.getByTestId("lp-guide").click();
  await page.locator(".lp-card").nth(4).click();
  await expect(page.locator("[data-model] [data-next-guide]")).toHaveCount(2);
  await expect(page.locator(".lp-card[data-blind]")).toHaveCount(8);
  await expect(page.locator(".lp-contour polyline, .wu-phrase [data-hand]")).toHaveCount(0);
  await expect(page.locator(".wu-note strong")).toHaveText(["·", "·", "·", "·"]);
  await advance(page);
  await expect(page.getByTestId("lp-inputs")).toContainText("1 /");
  await expect(page.locator(".wu[data-preview]")).toHaveCount(0);
});

test("24-key loop puts readable hand-specific finger numbers on the keys", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, "lp");
  const keyboard = page.locator(".lp-keyboard [data-key-bed]");
  const badges = keyboard.locator("[data-finger-badge]");
  const finger = (midi: number) => keyboard.locator(`[data-midi-note="${midi}"] [data-finger-badge]`);
  await expect(badges).toHaveCount(6);
  await expect(finger(48)).toHaveText("5");
  await expect(finger(60)).toHaveText("1");
  await advance(page);
  await expect(keyboard.locator("[data-midi-note]:has([data-next-guide]) [data-finger-label]")).toHaveText(["4", "2"]);

  // In B-flat the right hand crosses below the left and the tonic is a black key.
  await page.getByTestId("lp-key-4").click();
  await expect(finger(46)).toHaveAttribute("data-finger-badge", "right");
  await expect(finger(46)).toHaveText("1");
  await expect(finger(58)).toHaveAttribute("data-finger-badge", "left");
  await expect(finger(58)).toHaveText("5");
  await expect(badges).toHaveCount(6);
  for (const [width, height] of [[1280, 720], [1280, 800], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => badges.evaluateAll(nodes => nodes.every(badge => {
      const key = badge.closest("[data-midi-note]")!;
      const rect = key.querySelector("rect")!.getBoundingClientRect();
      const disc = badge.querySelector("circle")!.getBoundingClientRect();
      const label = badge.querySelector("text")!;
      const black = key.getAttribute("data-key-kind") === "black";
      const bottom = key.querySelector("[data-c-label]")?.getBoundingClientRect().top ?? rect.bottom;
      const top = black ? rect.top : document.querySelector('[data-key-kind="black"] rect')!.getBoundingClientRect().bottom;
      return parseFloat(getComputedStyle(label).fontSize) >= (black ? 11 : 16)
        && disc.left >= rect.left && disc.right <= rect.right && disc.top > top && disc.bottom < bottom;
    }))).toBe(true);
  }
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await expect(badges).toHaveCount(3);
  await expect(finger(58)).toHaveCount(0);
  await page.locator(".lp-card").nth(4).click();
  await expect(finger(48)).toHaveText("3");
  await expect(page.locator(".wu[data-preview]")).toHaveCount(0);
  await expect(finger(48)).toHaveText("2");
  await page.getByTestId("lp-fingering").click();
  await expect(badges).toHaveCount(0);
  await page.getByTestId("lp-fingering").click();
  await expect(badges).toHaveCount(3);
  await page.getByTestId("lp-guide").click();
  await expect(badges).toHaveCount(0);
});


test("R6 768 compact overview keeps 10 triad names and all 32 loop pitch labels inside their own cards", async ({page})=>{
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(()=>localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await open(page);
  const inspect=async (name:string,count:number)=>{
    const labels=page.locator(name);
    await expect(labels).toHaveCount(count);
    expect(await labels.evaluateAll(nodes=>{
      const r=(x:Element)=>x.getBoundingClientRect();
      return nodes.every(n=>{
        const card=n.closest(".tt-card,.lp-card")!,pair=r(n),bounds=r(card);
        const text=document.createRange();text.selectNodeContents(n);
        const ink=text.getBoundingClientRect();
        return [pair,ink].every(b=>b.top>=bounds.top-.5&&b.bottom<=bounds.bottom+.5&&b.right<=innerWidth-.5&&b.left>=-.5&&b.height>0);
      });
    })).toBe(true);
    const k=page.locator("[data-key-bed] [role=region] svg").last();
    await expect(k).toBeInViewport({ratio:1});
  };
  await inspect(".tt-card b",10);
  await returnToMap(page);
  await enterWarmup(page,"lp");
  await inspect(".lp-card .lp-card-name > span",32);
});

test("R6 Paper 24-key compact separate guidance bands never collide", async ({page}) => {
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab").getByRole("button",{name:"和声ラボ",exact:true}).click();
  await page.getByTestId("harmony-lab-map-loop24").click({position:{x:20,y:20}});
  const loop=page.getByTestId("loop24-view");
  await expect(loop).toBeVisible();
  const band=loop.locator(".lp-keyboard-head");
  const hand=loop.locator(".wu-feedback .lp-note");
  await expect(hand).toBeVisible();
  const fit=await hand.evaluate(node=>{
    const textRange=document.createRange();textRange.selectNodeContents(node);
    const first=textRange.getBoundingClientRect();
    const next=document.querySelector(".lp-keyboard-head > .hl-muted")!;
    const nextRange=document.createRange();nextRange.selectNodeContents(next);
    const second=nextRange.getBoundingClientRect();
    return {gap:second.top-first.bottom,text:first.width>0 && second.width>0};
  });
  expect(fit.text).toBe(true);
  expect(fit.gap).toBeGreaterThanOrEqual(1);
  await expect(band.getByRole("button",{name:"お手本を聴く"})).toBeInViewport({ratio:1});
  await expect(loop.locator(".lp-keyboard [data-key-bed] svg")).toBeInViewport({ratio:1});
});
