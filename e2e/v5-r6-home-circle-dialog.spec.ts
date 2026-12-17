import { expect, test } from "@playwright/test";

for (const viewport of [{width:1440,height:900}, {width:768,height:640}]) {
  test(`R6 Home circle dialog keeps titles and Deck link initially visible at ${viewport.width}`, async ({page}, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await page.goto("/?p104=none");
    await page.getByTestId("first-capture-samples").click();
    const shelf = page.getByTestId("home-liner");
    const trigger = shelf.getByRole("button", {name:"キーで聴く",exact:true});
    await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await expect(trigger).toBeInViewport({ratio:1});
    const main = page.locator("#main-content");
    await trigger.click();
    const dialog = page.getByRole("dialog",{name:"キーで聴く",exact:true});
    await expect(dialog.getByRole("button",{name:"閉じる",exact:true})).toBeFocused();
    const circle = dialog.getByRole("group",{name:"キーごとの進行の数"});
    await expect(circle.locator("[data-key-slot]")).toHaveCount(12);
    await expect(circle).toBeInViewport({ratio:1});
    const available = circle.locator('[data-key-slot]:not([data-count="0"])').first();
    await available.focus();await page.keyboard.press("Enter");
    await expect(available).toHaveAttribute("aria-pressed", "true");
    const track = dialog.locator(".lv-home-key-row").first();
    const title = track.locator(".lv-home-key-dialog-track");
    await expect(title).toHaveText(/王道進行|循環進行|丸サ進行/);
    await expect(title).not.toContainText("サンプル");
    await expect(track).toBeInViewport({ratio:1});
    await track.click();await expect(track).toHaveAttribute("aria-pressed","true");
    const seeAll=dialog.getByRole("button",{name:"Deck ですべて見る",exact:true});
    await expect(seeAll).toBeInViewport({ratio:1});
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBe(0);
    await page.screenshot({path:info.outputPath(`home-circle-paper-${viewport.width}.png`)});
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBe(0);
    await trigger.click();
    await expect(dialog.locator('.lv-home-key-row[aria-pressed="true"]')).toHaveCount(0);
    await seeAll.click();
    await expect(dialog).toHaveCount(0);await expect(page.locator('[data-nav="vault"]')).toHaveAttribute("aria-current","page");
  });
}
