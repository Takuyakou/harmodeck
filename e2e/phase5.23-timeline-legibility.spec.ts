import { expect, test } from "@playwright/test";
import {
  analyzeCurrentMidi,
  assertNoHorizontalOverflow,
  chooseFirstCandidate,
  loadMidiForPreAnalysis,
  openApp,
  waitForSidebarSettled,
} from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

test("the direct save form stays visible with the sidebar expanded at the reported narrow size", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 786, height: 836 });
  await openApp(page);

  const sidebar = page.locator("[data-sidebar]");
  if (await sidebar.getAttribute("data-sidebar") === "collapsed") {
    await page.getByRole("button", { name: "サイドバーを広げる" }).click();
  }
  await expect(sidebar).toHaveAttribute("data-sidebar", "expanded");
  await waitForSidebarSettled(page);

  await loadMidiForPreAnalysis(
    page,
    createMidiFixture({ bars: 20, voiceCount: 3 }),
    "save-popover-narrow.mid",
  );
  // P10.0-07: the workspace's save form (the narrow panel opens first).
  await analyzeCurrentMidi(page);
  await chooseFirstCandidate(page);
  const form = page.getByTestId("correction-save-form");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("correction-save-direct")).toBeVisible();
  await form.scrollIntoViewIfNeeded();

  const bounds = await form.evaluate((element) => {
    const formBounds = element.getBoundingClientRect();
    const mainBounds = document.querySelector("main")!.getBoundingClientRect();
    return {
      formLeft: formBounds.left,
      formRight: formBounds.right,
      formTop: formBounds.top,
      formBottom: formBounds.bottom,
      mainLeft: mainBounds.left,
      mainRight: mainBounds.right,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  });
  expect(bounds.formLeft).toBeGreaterThanOrEqual(0);
  expect(bounds.formRight).toBeLessThanOrEqual(bounds.viewportWidth);
  expect(bounds.formTop).toBeGreaterThanOrEqual(0);
  expect(bounds.formBottom).toBeLessThanOrEqual(bounds.viewportHeight);
  await assertNoHorizontalOverflow(page);
  await form.getByTestId("correction-save-direct").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
});
