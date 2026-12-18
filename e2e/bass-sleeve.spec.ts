import { test, expect, type Locator } from "@playwright/test";
import { openApp } from "./helpers/app";
import { openSyntheticBass, syntheticBassMidi, syntheticMicrophone, recordSyntheticBass } from "./helpers/bass-ui";

async function expectSharedTip(host: Locator, text: string | RegExp) {
  const tip = host.locator(":scope > .lv-tip");
  await expect(host).not.toHaveAttribute("title");
  await expect(tip).toHaveAttribute("data-tip", text);
  await expect(tip).toHaveCSS("opacity", "1");
  // A tip can have a bounding box but still be clipped by the scroll rail.
  await expect.poll(() => tip.evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    el.style.pointerEvents = "auto";
    try {
      return [left + 3, right - 3].every(x => document.elementFromPoint(x, (top + bottom) / 2) === el);
    } finally {
      el.style.removeProperty("pointer-events");
    }
  }), { message: `Unclipped tip for ${text}` }).toBe(true);
}

test("shared tips follow loop changes and allow seeking through the bass notes", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openSyntheticBass(page, true, 1, 32);
  const tile = page.locator(".bs-map button").first();
  await tile.hover();
  await expectSharedTip(tile, "右クリックでループ指定・右ドラッグで範囲を選択");
  await tile.click({ button: "right" });
  await expectSharedTip(tile, "右クリックでループ解除");
  await tile.click({ button: "right" });
  const last = page.locator(".bs-map button").last();
  await last.hover();
  await expectSharedTip(last, "右クリックでループ指定・右ドラッグで範囲を選択");
  const note = page.locator(".bs-note").nth(1);
  await note.locator("b").hover();
  await expectSharedTip(note, (await note.getAttribute("aria-label"))!);
  await note.locator("b").click();
  await expect(note).toHaveAttribute("data-active", "true");
});

test("practice cards use the common tips on hover and keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  const card = page.getByTestId("bass-home-card").first();
  await card.hover();
  await expectSharedTip(card, /未演奏/);
  const midi = page.getByTestId("bass-home-card").last();
  await midi.hover();
  await expectSharedTip(midi, /MIDI を読み込める/);
  await page.locator('[data-nav="chord-dojo"]').click();
  const warmup = page.getByTestId("harmony-lab-map-cof");
  await warmup.scrollIntoViewIfNeeded();
  await page.keyboard.press("Tab");
  await warmup.focus();
  await expectSharedTip(warmup, /1日3〜8分.*音階8打鍵/);
  const triads = page.getByTestId("harmony-lab-map-ten-triads");
  await triads.hover();
  await expectSharedTip(triads, /1日3〜8分.*トライアド/);
  const loop = page.getByTestId("harmony-lab-map-loop24");
  await loop.hover();
  await expectSharedTip(loop, /1日3〜10分.*24 の調/);
});

test("sleeve opens, cancels, packs on drop, and waits for track confirmation",async ({page})=>{
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  const home = page.getByTestId("bass-practice-home");
  const transfer = await page.evaluateHandle(bytes=>{
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "Practice.mid"));
    return data;
  }, [...syntheticBassMidi()]);
  const sleeve = page.locator(".hd-intake");
  await home.dispatchEvent("dragover",{dataTransfer:transfer});
  await expect(sleeve).toHaveAttribute("data-sleeve","open");
  await home.dispatchEvent("dragleave",{dataTransfer:transfer});
  await expect(sleeve).toHaveAttribute("data-sleeve","idle");
  await home.dispatchEvent("dragover",{dataTransfer:transfer});
  await home.dispatchEvent("drop",{dataTransfer:transfer});
  await expect(sleeve).toHaveAttribute("data-sleeve","packing");
  await expect(sleeve).toHaveAttribute("data-sleeve","idle");
  await expect(page.getByLabel("曲名",{exact:true})).toHaveValue("Practice");
  await expect(page.getByTestId("midi-bass-song")).toHaveCount(0);
  await page.getByRole("button",{name:"保存して練習する"}).click();
  await expect(page.locator(".bs-drums i")).toHaveCount(1);
});

test("bass loop extends, clears, then the example passes the two-bar boundary",async({page})=>{
  await openSyntheticBass(page);
  const tile = (first:number)=>page.locator('.bs-map [data-bar="'+first+'"]');
  const loop = page.locator('.bs-map [data-loop=true]');
  await tile(3).click({button:"right"});
  await tile(7).click({button:"right"});
  await expect(loop).toHaveCount(3);
  await tile(5).click({button:"right"});
  await expect(loop).toHaveCount(0);
  await tile(1).hover(); await page.mouse.down({button:"right"});
  await tile(5).hover(); await page.mouse.up({button:"right"});
  await expect(loop).toHaveCount(3);
  await page.getByRole("button",{name:"ループ",exact:true}).click();
  await page.getByTestId("midi-listen").click();
  await expect(page.locator(".bs-paper")).toHaveAttribute("data-page","3",{timeout:11000});
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("midi-bass-practice")).toHaveAttribute("data-practice-state","ready");
});

test("a synthetic take returns to that song and section through the Bass Practice band",async({page})=>{
  await syntheticMicrophone(page);
  await openSyntheticBass(page);
  await recordSyntheticBass(page);
  await page.getByRole("button",{name:"‹ Bass Practice"}).click();
  const band = page.getByTestId("bass-home-resume");
  await expect(band).toContainText("合成ベース A");
  await expect(band).toHaveCSS("height","48px");
  await expect(band.getByRole("button")).toHaveCSS("height","32px");
  await band.click();
  await expect(page.getByTestId("midi-bass-practice")).toBeVisible();
});

test("Voicing Loop keeps the shared resume band at both widths",async({page})=>{
  await page.addInitScript(()=>{
    const reference = {ideaId:"public-vl15-c",blockId:"c"};
    localStorage.setItem("loop-vault:voicing-loop-recents:v1",JSON.stringify({version:1,references:[reference]}));
    localStorage.setItem("loop-vault:voicing-loop-last:v1",JSON.stringify({version:1,reference,at:new Date().toISOString()}));
  });
  await openApp(page,"?p527Status=vl15-picker");
  await page.locator('[data-nav="voicing-loop"]').click();
  const band=page.getByTestId("voicing-loop-resume");
  for (const size of [{width:1280,height:720},{width:768,height:640}]) {
    await page.setViewportSize(size);
    await expect(band).toHaveCSS("height","48px");
    await expect(band.getByRole("button")).toHaveCSS("height","32px");
    await expect(band.getByRole("button")).toBeInViewport();
  }
});
