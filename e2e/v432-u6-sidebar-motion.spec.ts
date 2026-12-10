import { expect, test, type Page } from "@playwright/test";
import { openApp, waitForSidebarSettled } from "./helpers/app";

// V432-1 U6 (author's decision): switching screens from the sidebar slides one marker to the new entry, sinks the
// pressed icon for a moment and fades the content box in. The fixture build fades the box only with ?motion=1.

const SIZES = [[1280, 720], [1024, 720]] as const;
const ROUTE = ["capture", "vault", "settings", "home"] as const;

/** Records the transitions and animations that start on the marker, the content box and the icons. */
async function listen(page: Page) {
  await page.evaluate(() => {
    const log: string[] = [];
    (window as { __u6?: string[] }).__u6 = log;
    const marker = document.querySelector(".lv-nav-marker")!;
    marker.addEventListener("transitionrun", (event) => {
      if (event.target === marker) log.push(`marker:${(event as TransitionEvent).propertyName}`);
    });
    const main = document.getElementById("main-content")!;
    main.addEventListener("animationstart", (event) => {
      if (event.target === main) log.push(`main:${(event as AnimationEvent).animationName}`);
    });
    for (const icon of document.querySelectorAll(".lv-nav-item > svg")) {
      icon.addEventListener("transitionrun", (event) => {
        if (event.target === icon) log.push(`icon:${(event as TransitionEvent).propertyName}`);
      });
    }
  });
}
const events = (page: Page) => page.evaluate(() => (window as { __u6?: string[] }).__u6?.splice(0) ?? []);

/** The marker's top against the entry's top, and whether the marker is shown. */
const markerAt = (page: Page, nav: string) => page.evaluate((key) => {
  const marker = document.querySelector<HTMLElement>(".lv-nav-marker")!;
  const item = document.querySelector<HTMLElement>(`.lv-nav-item[data-nav="${key}"]`)!;
  if (getComputedStyle(marker).display === "none") return "hidden";
  return Math.abs(marker.getBoundingClientRect().top - item.getBoundingClientRect().top) <= 0.5 ? "on" : "off";
}, nav);

async function setSidebar(page: Page, state: "expanded" | "collapsed") {
  const current = await page.locator("[data-sidebar]").getAttribute("data-sidebar");
  if (current !== state) await page.locator("[data-sidebar-toggle]").click();
  await expect(page.locator("[data-sidebar]")).toHaveAttribute("data-sidebar", state);
  await waitForSidebarSettled(page);
}

for (const [width, height] of SIZES) {
  for (const state of ["expanded", "collapsed"] as const) {
    test(`U6 ${width}x${height} ${state}: the marker slides, the icon sinks, the content fades in`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openApp(page, "?motion=1");
      await listen(page);
      await setSidebar(page, state);
      await expect.poll(() => markerAt(page, "home")).toBe("on");
      // Opening, folding the sidebar and resizing put the marker in place without sliding.
      await page.setViewportSize({ width: width + 8, height });
      await expect.poll(() => markerAt(page, "home")).toBe("on");
      await page.setViewportSize({ width, height });
      await expect.poll(() => markerAt(page, "home")).toBe("on");
      expect((await events(page)).filter((name) => name.startsWith("marker:"))).toEqual([]);

      const marker = page.locator(".lv-nav-marker");
      const look = await marker.evaluate((element) => {
        const style = getComputedStyle(element);
        return { height: style.height, property: style.transitionProperty, duration: style.transitionDuration, easing: style.transitionTimingFunction };
      });
      expect(look.height).toBe("38px");
      expect(look.property).toContain("transform");
      expect(look.duration.split(",").map((part) => part.trim())).toContain("0.22s");
      expect(look.easing).toContain("cubic-bezier(0.2, 0.8, 0.2, 1)");

      for (const nav of ROUTE) {
        const item = page.locator(`.lv-nav-item[data-nav="${nav}"]`);
        const icon = item.locator("> svg");
        await item.hover();
        await page.mouse.down();
        expect(await icon.evaluate((element) => getComputedStyle(element).transform), nav).toBe("matrix(0.88, 0, 0, 0.88, 0, 0)");
        await page.mouse.up();
        await expect(item).toHaveAttribute("aria-current", "page");
        await expect.poll(() => markerAt(page, nav), { message: nav }).toBe("on");
        await page.waitForTimeout(300);
        const box = await page.locator("#main-content").evaluate((element) => ({
          opacity: getComputedStyle(element).opacity,
          running: element.getAnimations().length,
        }));
        expect(box, nav).toEqual({ opacity: "1", running: 0 });
        const seen = await events(page);
        expect(seen, nav).toContain("marker:transform");
        expect(seen, nav).toContain("main:lv-screen-enter");
        expect(seen, nav).toContain("icon:transform");
      }
    });
  }
}

test("U6 the marker takes the entry's colour: teal, Bass Practice purple, Custom Drill amber", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, "?motion=1");
  const colour = () => page.locator(".lv-nav-marker").evaluate((element) => ({
    bar: getComputedStyle(element, "::before").backgroundColor,
    tint: getComputedStyle(element).backgroundColor,
  }));
  for (const [nav, rgb] of [["bass-practice", "167, 156, 255"], ["custom-drill", "242, 193, 78"], ["voicing-loop", "66, 216, 198"]] as const) {
    await page.locator(`.lv-nav-item[data-nav="${nav}"]`).click();
    await expect.poll(() => markerAt(page, nav), { message: nav }).toBe("on");
    const tint = await page.evaluate((value) => {
      const probe = document.createElement("div");
      probe.style.background = `color-mix(in srgb, rgb(${value}) 9%, transparent)`;
      document.body.append(probe);
      const computed = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return computed;
    }, rgb);
    await expect.poll(colour, { message: nav }).toEqual({ bar: `rgb(${rgb})`, tint });
  }
  // The entry itself no longer paints the bar or the tint; the marker does.
  const own = await page.locator('.lv-nav-item[data-nav="voicing-loop"]').evaluate((element) => ({
    before: getComputedStyle(element, "::before").content,
    background: getComputedStyle(element).backgroundColor,
    weight: getComputedStyle(element).fontWeight,
  }));
  expect(own).toEqual({ before: "none", background: "rgba(0, 0, 0, 0)", weight: "600" });
});

test("U6 the fixture build switches the content box without the fade unless ?motion=1", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await listen(page);
  await page.locator('.lv-nav-item[data-nav="capture"]').click();
  await expect.poll(() => markerAt(page, "capture")).toBe("on");
  await page.waitForTimeout(300);
  const seen = await events(page);
  expect(seen).toContain("marker:transform");
  expect(seen.filter((name) => name.startsWith("main:"))).toEqual([]);
});

test("U6 reduced motion: no slide, no sink, no fade; the marker is put in place", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, "?motion=1");
  await listen(page);
  const marker = page.locator(".lv-nav-marker");
  expect(await marker.evaluate((element) => getComputedStyle(element).transitionProperty)).toBe("none");
  for (const nav of ROUTE) {
    const item = page.locator(`.lv-nav-item[data-nav="${nav}"]`);
    await item.hover();
    await page.mouse.down();
    expect(await item.locator("> svg").evaluate((element) => getComputedStyle(element).transform), nav).toBe("none");
    await page.mouse.up();
    await expect(item).toHaveAttribute("aria-current", "page");
    expect(await markerAt(page, nav), nav).toBe("on");
    const main = await page.locator("#main-content").evaluate((element) => getComputedStyle(element).animationName);
    expect(main, nav).toBe("none");
  }
  expect(await events(page)).toEqual([]);
});
