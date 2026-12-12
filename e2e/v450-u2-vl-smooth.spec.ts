import { expect, test } from "@playwright/test";

test("Voicing Loop advances every frame for four bars without rendering on each sync", async ({ page }) => {
  test.setTimeout(45_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/?p527Status=smooth-16&vl14probe=1");
  await page.locator('[data-nav="voicing-loop"]').click();
  const workspace = page.getByTestId("voicing-loop-workspace");
  await expect(workspace).toBeVisible();
  const bpm = page.getByTestId("global-bpm-value");
  if (await bpm.getAttribute("aria-valuenow") !== "120") {
    await bpm.dblclick();
    const input = page.getByTestId("global-bpm-input");
    await input.fill("120");
    await input.press("Enter");
  }
  await expect(bpm).toHaveAttribute("aria-valuenow", "120");
  await page.locator("#voicing-loop-count-in").selectOption("0");
  await workspace.getByRole("button", { name: "開始", exact: true }).click();
  const line = page.getByTestId("voicing-loop-playhead");
  const stats = await line.evaluate(async (element) => {
    type Probe = { frames: { progressionBeat: number }[]; renders: number; effectStarts: unknown[] };
    const probe = (window as unknown as { __vl14Probe: Probe }).__vl14Probe;
    const beat = () => probe.frames.at(-1)?.progressionBeat ?? 0;
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    while (beat() <= 0) await frame();
    const end = beat() + 16;
    const renders = probe.renders;
    const starts = probe.effectStarts.length;
    const positions: number[] = [];
    while (beat() < end) {
      positions.push(parseFloat(element.style.transform.slice("translateX(".length)));
      await frame();
    }
    return { positions, renders: probe.renders - renders, restarts: probe.effectStarts.length - starts };
  });
  expect(stats.restarts).toBe(0);
  expect(stats.positions.length).toBeGreaterThan(100);
  stats.positions.forEach((x, i, values) => {
    if (i >= 1) expect(x).toBeGreaterThanOrEqual(values[i - 1]!);
    if (i >= 2) expect(x).toBeGreaterThan(values[i - 2]!);
  });
  console.log("four bars", { frames: stats.positions.length, renders: stats.renders });
  expect(stats.renders).toBeLessThanOrEqual(4 + 3);
});
