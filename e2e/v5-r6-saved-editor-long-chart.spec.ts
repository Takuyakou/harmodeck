import { expect, test } from "@playwright/test";

const labels = ["Am9", "D13", "Gmaj9", "Cmaj9", "F#m7b5", "B7#5", "Em9", "E7#5", "Am7", "D7", "Gm7", "C7", "Fmaj7", "Bbmaj7", "Em7b5", "A7"];
for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 saved 16-bar progression keeps the opening chord qualities at ${viewport.width}`, async ({page}, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await page.goto("/?p104=none&p528Direct=1");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", {name:"テキスト", exact:true}).click();
    await page.getByTestId("text-progression-input").fill(`| ${labels.join(" | ")} |`);
    await page.getByTestId("text-progression-key").click();
    await page.getByTestId("text-progression-key-list").locator('[data-value="C major"]').click();
    await page.getByTestId("text-progression-name").fill("16小節のレコード");
    await page.getByTestId("text-progression-save").click();
    await page.getByTestId("vault-preview").getByRole("button", {name:"開いて編集", exact:true}).click();
    const ws = page.getByTestId("correction-workspace");
    const timeline = ws.getByTestId("correction-timeline-scroll");
    await expect(timeline).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const initialBars = viewport.width === 1440 ? 8 : 4;
    await expect(ws.getByTestId(`correction-zoom-${initialBars}`)).toHaveAttribute("aria-checked", "true");
    const measure = () => timeline.evaluate(el => {
      const edge=el.getBoundingClientRect();const inner={left:edge.left+el.clientLeft,right:edge.left+el.clientLeft+el.clientWidth};
      const toText=(s:string) => s.replaceAll("♯", "#").replaceAll("♭", "b");
      const cards = [...el.querySelectorAll('[data-testid="correction-card"]')].map(c => {
        const r=c.getBoundingClientRect(), label=c.querySelector<HTMLElement>("[data-full-name]")!;
        const range=document.createRange();range.selectNodeContents(label);
        return {visible:r.left>=inner.left-1&&r.right<=inner.right+1,full:toText(label.dataset.fullName??""),painted:toText(label.textContent??""),inkInside:[...range.getClientRects()].every(line=>line.left>=r.left-1&&line.right<=r.right+1)};
      });
      return {left:el.scrollLeft,width:el.clientWidth,cards};
    });
    const opening = await measure();
    expect(opening.left).toBe(0);
    const cards = opening.cards.filter(c=>c.visible);
    expect(cards.map(c=>c.full)).toEqual(labels.slice(0, initialBars));
    expect(cards.map(c=>c.painted)).toEqual(labels.slice(0, initialBars));
    expect(cards.every(c=>c.inkInside)).toBe(true);
    await page.screenshot({path:info.outputPath(`saved-16-bars-${viewport.width}-opening.png`)});
    const overall=ws.getByTestId("correction-zoom-all");
    await overall.click();
    await expect(overall).toHaveAttribute("aria-checked", "true");
    await expect(ws.getByTestId("correction-card")).toHaveCount(16);
    const all=await measure();
    expect(all.cards.map(c=>c.full)).toEqual(labels);
    expect(all.cards.every(c=>c.painted===c.full||c.painted.endsWith("…")||c.painted==="")).toBe(true);
    await expect(ws.getByTestId("correction-card").last()).toHaveAccessibleName(/A7/);
    await page.screenshot({path:info.outputPath(`saved-16-bars-${viewport.width}-overall.png`)});
  });
}
