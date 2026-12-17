import { expect, test, type Locator } from "@playwright/test";
import { openDojo } from "./helpers/p12";

async function checkWhole(locator: Locator, verticalLimit = 0) {
  const box = await locator.boundingBox();
  const main = await locator.page().locator("#main-content").boundingBox();
  expect(box).not.toBeNull();
  expect(main).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(main!.x - 1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(main!.x + main!.width + 1);
  expect(box!.y).toBeGreaterThanOrEqual(main!.y - 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(main!.y + main!.height + verticalLimit);
}

for (const viewport of [{width:1440,height:900},{width:768,height:640}]) {
  test(`Dojo shelf and all real Jazz lessons are initially reachable at ${viewport.width}`, async ({page}) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await openDojo(page,"no-midi");
    await page.evaluate(() => document.fonts.ready);
    const guide=page.getByRole("list",{name:"ガイド練習の段"});
    const lab=page.getByRole("list",{name:"和声ラボの4トラック"});
    await expect(guide.getByRole("listitem")).toHaveCount(9);
    await expect(lab.getByRole("listitem")).toHaveCount(4);
    await checkWhole(guide,1);
    await checkWhole(lab,1);
    await checkWhole(page.getByTestId("home-guide-levels"),1);
    await checkWhole(page.getByTestId("home-harmony-lab-map"),1);
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await page.getByTestId("dojo-catalogue-category-jazz-progressions").click();
    const jazz=page.getByTestId("dojo-jazz-group");
    await expect(jazz.getByTestId("jazz-open")).toHaveCount(12);
    for(const entry of await jazz.locator("[data-jazz-item]").all()) await checkWhole(entry,1);
    await expect(jazz.getByTestId("jazz-list-version").first()).toBeEnabled();
    const main=page.locator("#main-content");
    expect(await main.evaluate(e=>e.scrollTop)).toBe(0);
    expect(await main.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThanOrEqual(1);
  });
}

test("Endless displays the actual 12-key round, never pre-discloses notes, and resets on the next real round", async ({page}) => {
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await openDojo(page,"no-midi");
  await page.getByRole("button",{name:"定番の進行",exact:true}).click();
  await page.getByTestId("dojo-random-toggle").click();
  await page.getByRole("button",{name:"ii–V–I を練習する",exact:true}).click();
  const rail=page.getByTestId("endless-key-rail");
  const active=rail.locator('[aria-current="step"]');
  const skip=page.getByRole("button",{name:"このキーをとばす",exact:true});
  await expect(rail.getByRole("listitem")).toHaveCount(12);
  await expect(rail.locator("[data-kind]")).toHaveCount(0);
  await expect(active).toHaveAttribute("data-key", (await page.locator("[data-endless-key]").getAttribute("data-endless-key"))!);
  await expect(page.getByTestId("dojo-score").locator("[data-score-midi]")).toHaveCount(0);
  await expect(page.getByTestId("keys-mini-roll")).toHaveCount(0);
  await checkWhole(rail,1);
  await checkWhole(page.locator(".dojo-keyboard"),1);
  const visited = new Set<string>();
  for(let i=0;i<12;i+=1) {
    const key=(await active.getAttribute("data-key"))!;
    expect(visited.has(key)).toBe(false);
    visited.add(key);
    await skip.click();
    if(i<11) await expect(rail.locator(`[data-key="${key}"]`)).toHaveAttribute("data-kind","skipped");
  }
  await expect(rail).toHaveAttribute("aria-label","2巡目、12キーの進行状況");
  await expect(rail.locator("[data-kind]")).toHaveCount(0);
  await expect(active).toHaveCount(1);
});
