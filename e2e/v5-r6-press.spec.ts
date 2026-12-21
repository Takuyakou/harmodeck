import { expect, test } from "@playwright/test";

for (const width of [768, 1440]) {
  test(`Printed labels, tempo shortcut and input tabs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
    await page.goto("/?p104=vault&motion=1");
    const play = page.getByTestId("home-feature-play");
    await expect(play).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect.poll(() => play.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByTestId("home-preview-tempo").getByRole("button").click();
    await expect(page.getByTestId("global-bpm-value")).toHaveAttribute("data-open", "true");
    await page.keyboard.press("Escape");
    await play.click();
    const trace = page.locator(".lv-home-vinyl-trace");
    await expect(trace).toBeVisible();
    const offset = () => trace.evaluate(e => getComputedStyle(e).strokeDashoffset);
    await expect.poll(offset).not.toEqual(await offset());
    await play.click();

    await page.locator('[data-nav="capture"]').click();
    await expect(page.locator(".hd-catalogue")).toContainText("CAPTURE");
    const frame = page.getByTestId("capture-mode-tabs-frame");
    const position = () => frame.evaluate(el => new DOMMatrix(getComputedStyle(el, "::after").transform).m41);
    await expect.poll(position).toBe(0);
    await frame.getByRole("button", { name: "テキスト" }).click();
    await expect.poll(position).toBeGreaterThan(20);
    await frame.getByRole("button", { name: "MIDI" }).click();
    await expect.poll(position).toBe(0);

    await page.locator('[data-nav="chord-dojo"]').click();
    const toggle = page.getByTestId("home-today-details");
    await toggle.click();
    const edition = page.locator(".lv-app-header-kicker");
    await expect(edition).toContainText("HD–02");
    await toggle.click();
    await expect(edition).not.toContainText("HD–02");
    await expect(page.locator(".daily-item .hl-print-disc")).toHaveCount(3);
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await expect(edition).toContainText("HD–06");
    await expect(page.locator(".daily-item")).toHaveCount(0);
  });
}

for (const width of [768, 1180, 1440]) {
  test(`all mode headings align with Voicing Loop at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
    await page.goto("/?p12=no-midi");
    const header = page.locator(".lv-app-header-title");
    const geometry = () => header.evaluate(async title => {
      await document.fonts.ready;
      const box = title.getBoundingClientRect();
      return {
        y: box.y, height: box.height, size: getComputedStyle(title).fontSize,
        clipped: title.scrollWidth > title.clientWidth + 1,
      };
    });
    await page.locator('[data-nav="voicing-loop"]').click();
    await expect(header).toHaveText("Voicing Loop");
    const reference = await geometry();
    expect(reference.clipped).toBe(false);
    for (const [mode, name] of [
      ["home", "ホーム"], ["capture", "取り込む"], ["vault", "Deck"],
      ["bass-practice", "Bass Practice"], ["custom-drill", "Custom Drill"],
      ["song-practice", "Song Practice"], ["chord-dojo", "Chord Dojo"],
    ]) {
      await page.locator(`[data-nav="${mode}"]`).click();
      await expect(header).toHaveText(name);
      await expect.poll(geometry, { message: name }).toEqual(reference);
    }
    await page.getByTestId("home-master").getByRole("button").click();
    await expect(page.locator(".lv-app-header-kicker")).toContainText("HD–01");
    await expect.poll(geometry).toEqual(reference);
  });
}

test("Voicing Loop title stays put on the menu, in practice and on return", async ({page}) => {
  await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button",{name:"テキスト",exact:true}).click();
  await page.getByTestId("text-progression-name").fill("循環進行");
  await page.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 | A7 |");
  await page.getByTestId("text-progression-save").click();
  await page.getByTestId("vault-preview").waitFor();
  await page.locator('[data-nav="voicing-loop"]').click();
  const title = page.locator(".lv-app-header-title");
  const start = page.getByTestId("voicing-loop-preview-practice");
  await start.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [768,1280,1584]) {
    await page.setViewportSize({width,height:width===768?640:900});
    const box = await title.boundingBox();
    await start.click();
    await page.getByTestId("voicing-loop-workspace").waitFor();
    const back = page.locator(".lv-app-header-home");
    await back.hover();
    await expect.poll(() => title.boundingBox()).toEqual(box);
    await expect(back.locator(".lv-app-header-home-chevron")).toBeInViewport();
    await back.click();
    await start.waitFor();
    await expect.poll(() => title.boundingBox()).toEqual(box);
  }
});

test("vinyl sweeps from the needle once and leaves the slow trace running", async ({page}) => {
  await page.goto("/?p104=vault&motion=1");
  const record = page.locator(".lv-home-loop-record");
  await record.click();
  const states = await page.locator(".lv-home-loop-transport").evaluate(async root => {
    const samples: number[][] = [];
    const start = performance.now();
    while (performance.now() - start < 3200) {
      await new Promise(requestAnimationFrame);
      const sweep = root.querySelector<SVGGElement>(".lv-home-vinyl-sweep");
      const trace = root.querySelector<SVGGElement>(".lv-home-vinyl-trace");
      if (!sweep?.style.opacity || !trace) continue;
      samples.push([Number(sweep.style.opacity), parseFloat(sweep.style.strokeDashoffset), parseFloat(trace.style.strokeDashoffset)]);
      if (samples.some(s => s[0]! > .3) && samples.at(-1)![0] === 0) break;
    }
    return samples;
  });
  expect(states.some(([alpha,offset,trace]) => alpha! > .3 && offset! < 0 && offset! > trace!)).toBe(true);
  expect(states.at(-1)![0]).toBe(0);
  await page.emulateMedia({ reducedMotion:"reduce" });
  await expect(page.locator(".lv-home-loop-transport .lv-home-vinyl-sweep")).toBeHidden();
  await record.click();
});
