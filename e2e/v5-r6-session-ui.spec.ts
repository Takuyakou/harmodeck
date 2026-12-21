import { expect, test } from "@playwright/test";

for (const width of [768, 1440]) {
  test(`guide and lab progress share their baselines at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
    await page.goto("/?p12=no-midi");
    await page.locator('[data-nav="chord-dojo"]').click();
    await expect(page.getByTestId("home-guide")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("home-harmony-lab")).not.toContainText(/Unit\s*\d+/);
    for (const [a,b] of [["guide-level","harmony-track-head"],["guide-bar","harmony-track-bar"]]) {
      const left = await page.locator(".dojo-home-" + a).first().boundingBox();
      const right = await page.locator(".dojo-home-" + b).first().boundingBox();
      expect(Math.abs(left!.y-right!.y)).toBeLessThanOrEqual(1);
    }
    await page.getByTestId("home-standard").getByRole("button").click();
    const strip=page.locator(".dojo-builtin-jump");
    await expect(strip).toHaveAttribute("data-pick","on");
    const marker=()=>strip.evaluate(el=>getComputedStyle(el,"::before").transform);
    const from=await marker();
    const rail = await strip.boundingBox();
    await page.getByTestId("dojo-catalogue-category-jazz-progressions").click();
    await expect.poll(marker).not.toEqual(from);
    await expect(page.getByTestId("dojo-jazz-group")).toBeVisible();
    expect(await strip.boundingBox()).toEqual(rail);
  });
}

test("rapid pause/resume keeps the same trace and never rewinds the platter", async ({ page }) => {
  await page.goto("/?p104=vault&motion=1");
  const record=page.locator(".lv-home-loop-record");
  await record.click();
  await expect(page.locator(".lv-home-loop-transport .lv-home-vinyl-trace")).toBeAttached();
  const stable=await record.evaluate(async el=>{
    if (!(el instanceof HTMLButtonElement)) return false;
    const trace=el.parentElement!.querySelector(".lv-home-vinyl-trace");
    const wax=el.parentElement!.querySelector(".lv-home-vinyl-wax")!;
    let last=0;
    for(let i=0;i<24;i++){
      if(i%2===0)el.click();
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      const angle=parseFloat(wax.getAttribute("transform")?.slice(7)??"");
      if(!Number.isFinite(angle)||angle<last-.01||!trace?.isConnected||!el.parentElement!.querySelector(".lv-home-vinyl-playhead"))return false;
      last=angle;
    }
    return true;
  });
  expect(stable).toBe(true);
  await page.locator(".lv-home-all").first().click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label","Deck");
});
