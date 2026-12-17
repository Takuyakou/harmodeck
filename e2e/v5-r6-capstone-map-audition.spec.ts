import { expect, test, type Page } from "@playwright/test";
import { openGuideMap } from "./helpers/guidedMap";
import { openDojo } from "./helpers/p12";

const practiceFiles = (page: Page) => page.evaluate(() => [
  "loop-vault:guided-course-v1:data", "loop-vault:guided-course-v1:tmp",
  "loop-vault:guided-course-advanced-v1:data", "loop-vault:guided-course-advanced-v1:tmp",
].map(key => localStorage.getItem(key)));

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Paper: capstone map audio only, with stop and clean return at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "no-midi");
    await openGuideMap(page);
    const map = page.getByTestId("course-map");
    const audition = map.getByTestId("course-capstone-listen");
    const station = map.getByTestId("course-station-capstone");
    await expect(station).toHaveAttribute("data-state", "locked");
    const before = await practiceFiles(page);
    const states = () => map.locator(".gc-st").evaluateAll(elements => elements.map(element => element.getAttribute("data-state")));
    const beforeStates = await states();
    await expect(audition).toBeInViewport({ ratio: 1 });
    await expect(audition).toHaveAccessibleName("総合確認の例を聴く");
    await page.screenshot({ path: info.outputPath("paper-capstone-map-ready.png") });

    await audition.click();
    await expect(audition).toHaveAttribute("data-playback-state", "playing", { timeout: 15000 });
    await expect(audition).toHaveAccessibleName("総合確認の例を止める");
    await expect(station).toHaveAttribute("aria-pressed", "true");
    await expect(map.getByTestId("course-map-detail").locator(".gc-pv, .gc-hear")).toHaveCount(0);
    await expect(page.getByTestId("course-map-go")).toHaveCount(0);
    await expect(page.locator("[data-score-midi], [data-testid=advanced-progress], [data-testid=course-progress]")).toHaveCount(0);
    expect(await practiceFiles(page)).toEqual(before);
    expect(await states()).toEqual(beforeStates);
    await page.screenshot({ path: info.outputPath("paper-capstone-map-audition.png") });

    await audition.press("Enter");
    await expect(audition).toHaveAttribute("data-playback-state", "idle");
    await expect(audition).toBeFocused();
    await audition.click();
    await expect(audition).toHaveAttribute("data-playback-state", "playing", { timeout: 15000 });
    await expect(audition).toHaveAttribute("data-playback-state", "idle", { timeout: 8000 });

    await audition.click();
    await expect(audition).toHaveAttribute("data-playback-state", "playing", { timeout: 15000 });
    await map.getByTestId("dojo-back").click();
    await expect(page.getByTestId("dojo-home")).toBeVisible();
    await openGuideMap(page);
    await expect(audition).toHaveAttribute("data-playback-state", "idle");
    expect(await practiceFiles(page)).toEqual(before);
    expect(await states()).toEqual(beforeStates);
  });
}
