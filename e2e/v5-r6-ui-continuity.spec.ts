import { expect, test } from "@playwright/test";

for (const skin of ["moss", "paper", "mono", "rose"]) {
  test(`R6 header, tooltips and chord strip • ${skin}`, async ({page}) => {
    await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
    await page.goto("/?p104=vault");
    const nav = page.locator(".lv-top-nav");
    const dojo = nav.getByRole("button", {name:"Chord Dojo"});
    const chord = page.locator(".lv-home-strip-chord").filter({hasText:"Fmaj7"}).first();
    await expect(chord).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440,1376,1200,1199,1100,1099,930,768]) {
      await page.setViewportSize({width, height:width < 1000 ? 640 : 900});
      await expect(dojo.locator(".lv-nav-mark")).toBeVisible({visible:width < 1200});
      await expect(dojo.locator(".lv-nav-label")).toBeVisible({visible:width >= 1200});
      expect(await nav.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await page.locator(".lv-home-strip-chord").evaluateAll(nodes =>
        nodes.every(el => el.scrollWidth <= el.clientWidth && el.clientWidth >= 32))).toBe(true);
    }
    for (const button of [dojo, nav.locator("[data-titlebar-search]"), nav.locator('[data-nav="settings"]'), page.locator(".lv-midi-chip")]) {
      await button.hover();
      await expect(button.locator(".lv-tip")).toHaveCSS("opacity","1");
      await expect(button.locator(".lv-tip")).toBeInViewport({ratio:1});
    }
    await page.mouse.move(0,180);
    await dojo.focus();
    await page.keyboard.press("ArrowRight");
    await expect(nav.locator('[data-nav="bass-practice"]')).toBeFocused();
    await expect(nav.locator('[data-nav="home"]')).toHaveAttribute("aria-current","page");
    await page.keyboard.press("Enter");
    await expect(nav.locator('[data-nav="bass-practice"]')).toHaveAttribute("aria-current","page");
  });
}

test("Paper stop text keeps a readable surface in every Bass drill", async ({page}) => {
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await page.goto("/?p104=none");
  const bass = page.locator('[data-nav="bass-practice"]');
  for (const mode of ["degree","rhythm","root-motion","bassline"]) {
    await bass.click();
    await page.locator(`[data-testid="bass-home-card"][data-mode="${mode}"]`).click();
    const play = page.locator(".bp-play:visible");
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed","true");
    await page.mouse.move(0,0);
    await expect(play).toHaveCSS("background-color","rgb(245, 226, 229)");
    await expect(play).toHaveCSS("color","rgb(154, 52, 67)");
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed","false");
  }
});

test("SP locates Song Practice through the shared search", async ({page}) => {
  await page.goto("/?p104=none");
  await page.locator("[data-titlebar-search]").click();
  await page.getByTestId("command-palette-input").fill("SP");
  await page.getByRole("option", {name:/Song Practice/}).click();
  await expect(page.locator('[data-nav="song-practice"]')).toHaveAttribute("aria-current","page");
});
