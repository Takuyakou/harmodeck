import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

for (const viewport of [{width:1440,height:900},{width:768,height:640}]) {
  test(`R6 Dojo uses ten distinct local covers and retains the real launch labels at ${viewport.width}`, async ({page}) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await openDojo(page,"no-midi");
    const home=page.getByTestId("dojo-home");
    await expect(home.getByTestId("home-resume")).toHaveCount(0);
    const covers=home.locator("[data-dojo-album]");
    // v5.1: Quick Practice added two jackets and 自分の進行 one, so the home now shows ten.
    await expect(covers).toHaveCount(10);
    await expect(home.getByTestId("home-today").locator('[data-dojo-album="today"]')).toBeVisible();
    expect(await covers.evaluateAll(nodes=>new Set(nodes.map(el=>el.querySelector(".dojo-jacket-color")?.getAttribute("fill"))).size)).toBe(10);
    for(const cover of await covers.all()) await expect(cover).toBeInViewport({ratio:1});
    const start=home.getByRole("button",{name:"ガイド練習",exact:true});
    expect(await start.evaluate(button=>{
      const range=document.createRange();range.selectNodeContents(button);
      return Array.from(range.getClientRects()).filter(rect=>rect.width>1&&rect.height>1).length;
    })).toBe(1);
    if(viewport.width===768) {
      for(const shortcut of await home.locator(".dojo-r6-sleeve-button").all()) {
        await expect(shortcut).toBeInViewport({ratio:1});
        expect(await shortcut.evaluate(button=>{
          const outer=button.getBoundingClientRect();
          return [...button.querySelectorAll(".dojo-r6-sleeve-face,.dojo-r6-sleeve-disc")].every(part=>{
            const r=part.getBoundingClientRect();
            return r.left>=outer.left-1&&r.right<=outer.right+1&&r.top>=outer.top-1&&r.bottom<=outer.bottom+1;
          });
        })).toBe(true);
      }
    }
    await page.getByTestId("home-guide-levels").click();
    await page.getByTestId("course-map-go").click();
    await expect(page.getByTestId("course-demo-card")).toBeVisible();
  });
}
