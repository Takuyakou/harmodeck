import { expect, test } from "@playwright/test";

test("Home follows playback, BPM, pause, cue, reduced motion and stop", async ({ page }) => {
  await page.goto("/?p104=vault");
  const record = page.locator(".lv-home-loop-record");
  const play = page.getByTestId("home-feature-play");
  const wax = page.locator(".lv-home-loop-transport .lv-home-vinyl-wax");
  const label = page.locator(".lv-home-loop-transport .lv-home-vinyl-date");
  await expect(record).toBeVisible();
  const date = await label.textContent();
  await play.click();
  await expect(label).toHaveText(/^\d+ · \d+$/);
  await expect(wax).toHaveAttribute("transform", /rotate/);
  const angle = () => wax.getAttribute("transform");
  const first = await angle();
  await page.getByTestId("global-bpm-up").click();
  await expect.poll(angle).not.toBe(first);
  await play.click();
  await expect(record).toHaveAttribute("data-cued", "true");
  const parked = await angle();
  await page.waitForTimeout(140);
  expect(await angle()).toBe(parked);
  await record.press("ArrowRight");
  await expect.poll(angle).not.toBe(parked);
  const cue = await label.textContent();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(wax).not.toHaveAttribute("transform");
  await play.click();
  await expect.poll(() => label.textContent()).not.toBe(cue);
  await expect(wax).not.toHaveAttribute("transform");
  await play.press("Escape");
  await expect(label).toHaveText(date!);
  await expect(wax).not.toHaveAttribute("transform");
});

test("Deck and Dojo open their record on hover, close on exit and keep layout", async ({ page }) => {
  await page.goto("/?p104=vault");
  for (const [route, hostClass, discClass, sleeveClass] of [
    // v5.1: the Deck's detail shows the progression's jacket (the same one in its row, Voicing Loop and Chord Dojo).
    ["vault", ".lv-vault-preview-head", ".lv-pm-disc", ".lv-pm-sleeve"],
    ["chord-dojo", "[data-testid=home-standard]", ".dojo-album-disc", ".dojo-album-sleeve"],
  ] as const) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.locator(`[data-nav="${route}"]`).click();
    const host = page.locator(hostClass);
    const disc = host.locator(discClass);
    await expect(disc).toBeVisible();
    // A rotated SVG group changes bounding width. Its centre tracks the actual slide.
    const x = () => disc.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.x + rect.width / 2;
    });
    const initial = await x();
    await host.hover();
    await expect.poll(x).toBeGreaterThan(initial + 2);
    await expect(host.locator(sleeveClass)).not.toHaveCSS("transform", "none");
    const bounds = await host.boundingBox();
    await page.mouse.move(1, 1);
    await expect.poll(x).toBeCloseTo(initial, 0);
    expect(await host.boundingBox()).toEqual(bounds);
    await host.locator("button:visible").first().focus();
    await expect.poll(x).toBeGreaterThan(initial + 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(disc).toHaveCSS("transform", "none");
    await expect(host.locator(sleeveClass)).toHaveCSS("transform", "none");
  }
});

test("Dojo illustrated lessons slide the record without shifting their live figures", async ({ page }) => {
  await page.goto("/?p104=vault");
  await page.locator('[data-nav="chord-dojo"]').click();
  const art = page.locator(".dojo-home-art-box .dojo-home-art");
  await expect(art).toHaveCount(4);
  for (const item of await art.all()) {
    const live = item.locator(".dojo-home-album-live");
    // Measure the viewport, not the animated notes drawn inside it.
    const position = () => live.evaluate(el => {
      const { a, d, e, f } = (el as SVGSVGElement).getScreenCTM()!;
      return [a, d, e, f];
    });
    const bounds = await position();
    // The real launch button overlays the artwork, so point at the cover through it.
    const box = (await item.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(item.locator(".dojo-album-disc")).not.toHaveCSS("transform", "none");
    expect(await position()).toEqual(bounds);
  }
});

test("Volume controls, practice icons and the mode marker follow all four skins", async ({ browser }) => {
  for (const skin of ["moss", "rose", "paper", "mono"]) {
    const page = await browser.newPage({ viewport: { width: 768, height: 640 }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
      await page.goto("/?p104=vault");
      const bass = page.locator('.lv-home-practice-icon[data-kind="bass-practice"]');
      await expect(bass).toBeVisible();
      const mutes = page.locator(".lv-volume-mute");
      await expect(mutes).toHaveCount(2);
      const accent = await page.locator(".lv-nav-marker").evaluate(el => getComputedStyle(el).color);
      const idle = await mutes.first().evaluate(el => getComputedStyle(el).color);
      await expect(mutes.last()).toHaveCSS("color", idle);
      await expect(bass).toHaveCSS("color", idle);
      await mutes.last().hover();
      await expect(mutes.last()).toHaveCSS("color", accent);
      await bass.hover();
      await expect(bass).toHaveCSS("color", accent);
      await page.locator('[data-nav="bass-practice"]').click();
      await expect(page.locator(".lv-nav-marker")).toHaveCSS("color", accent);
    } finally {
      await page.close();
    }
  }
});

for (const width of [768, 1440]) {
  test(`Home aligns the stylus with the roll through gaps and seeks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
    await page.goto("/?p104=gaps");
    const play = page.getByTestId("home-feature-play");
    const stop = page.getByRole("button", { name: "停止", exact: true });
    const record = page.locator(".lv-home-loop-record");
    await play.click();
    await expect(page.locator(".lv-home-loop-transport .lv-home-vinyl-playhead")).toBeVisible();
    await expect(page.locator(".lv-home-loop-transport button")).toHaveCount(1);
    await expect(stop).toBeInViewport();
    const a = (await play.boundingBox())!;
    const b = (await stop.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(b.y).toBeCloseTo(a.y, 0);

    for (const chord of [0, 2, 3]) {
      if (chord) {
        await page.locator(`[data-roll-chord="${chord}"]`).click();
        await play.click();
      }

      // Wait until audio actually advances inside this chord, including on a cold start.
      await page.waitForFunction(index => {
        const cell = document.querySelector<HTMLElement>(`[data-roll-chord="${index}"]`)!;
        const head = document.querySelector<HTMLElement>(".lv-home-roll-head");
        if (!head || head.hidden) return false;
        const fraction = (new DOMMatrix(getComputedStyle(head).transform).e - cell.offsetLeft) / cell.offsetWidth;
        return fraction > 0.15 && fraction < 0.7;
      }, chord);
      await play.click();
      await expect(record).toHaveAttribute("data-cued", "true");
      await expect.poll(() => page.evaluate(index => {
        const cell = document.querySelector<HTMLElement>(`[data-roll-chord="${index}"]`)!;
        const head = document.querySelector<HTMLElement>(".lv-home-roll-head");
        const groove = document.querySelector<SVGPathElement>(".lv-home-vinyl-groove[data-current]");
        const tip = document.querySelector<SVGRectElement>(".lv-home-vinyl-arm rect")!;
        const center = document.querySelector<SVGCircleElement>(".lv-home-vinyl-hole")!;
        if (!groove || !head || head.hidden || Number(groove.dataset.vinylChord) !== index) return Infinity;
        const fraction = (new DOMMatrix(getComputedStyle(head).transform).e - cell.offsetLeft) / cell.offsetWidth;
        if (!(fraction > 0 && fraction < 1)) return Infinity;
        // Compare rendered coordinates, independently of the dial's angle formula.
        const at = groove.getPointAtLength(groove.getTotalLength() * (1 - fraction)).matrixTransform(groove.getScreenCTM()!);
        const origin = center.getBoundingClientRect();
        const angle = (x: number, y: number) => Math.atan2(y - origin.y - origin.height / 2, x - origin.x - origin.width / 2);
        const r = tip.getBoundingClientRect();
        return Math.abs(angle(at.x, at.y) - angle(r.x + r.width / 2, r.y + r.height / 2)) * 180 / Math.PI;
      }, chord)).toBeLessThan(0.3);
    }
    await stop.click();
    await expect(stop).toBeHidden();
    await expect(page.locator(".lv-home-loop-transport .lv-home-vinyl-playhead")).toHaveCount(0);
  });
}
