import { expect, test, type Locator } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

const PITCH = 61; // C♯4 is not in the first C chord.
const ANSWER = "[data-score-midi],[data-answer-marker],[data-studio-guide],[data-finger-label],[data-guide-hand],[data-result-mark],.keys-roll-note";

async function visibleKeyboard(svg: Locator) {
  return svg.evaluate(el => {
    const visible = (target: Element) => {
      const r=target.getBoundingClientRect();
      let left=0, top=0, right=innerWidth, bottom=innerHeight;
      const clipped=(overflow: string)=>["hidden","clip","auto","scroll"].includes(overflow);
      for (let a=target.parentElement; a; a=a.parentElement) {
        const style=getComputedStyle(a), box=a.getBoundingClientRect();
        if (clipped(style.overflowX)) { left=Math.max(left,box.left+a.clientLeft); right=Math.min(right,box.left+a.clientLeft+a.clientWidth); }
        if (clipped(style.overflowY)) { top=Math.max(top,box.top+a.clientTop); bottom=Math.min(bottom,box.top+a.clientTop+a.clientHeight); }
      }
      const hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
      return {left:r.left,top:r.top,width:r.width,height:r.height,hit:!!hit&&target.contains(hit),
        clipped:Math.max(0,left-r.left,top-r.top,r.right-right,r.bottom-bottom)};
    };
    const main = document.querySelector("#main-content")!;
    const key = (midi: number) => el.querySelector(`[data-midi-note="${midi}"] > rect`)!;
    return {svg:visible(el), first:visible(key(36)), last:visible(key(84)),
      vertical:main.scrollHeight-main.clientHeight, scrollTop:main.scrollTop};
  });
}

for (const [width,height] of [[1440,900],[768,640]]) {
  test(`Paper ${width}×${height}: retain a neutral drill piano in ② and expose the real answer only via Hint`, async ({page}) => {
    await page.setViewportSize({width,height});
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await openDojo(page);
    await page.getByRole("button",{name:"ボイシングドリル",exact:true}).click();
    await page.getByTestId("drill-open-cycle-a").click();
    const v=page.getByTestId("dojo-drill");
    await expect(page.locator("html")).toHaveAttribute("data-app-skin","paper");
    await expect(v).toHaveAttribute("data-midi-kind","connected");
    await v.getByTestId("dojo-stage-2").click();
    await expect(v).toHaveAttribute("data-drill-stage","recall");
    await v.getByTestId("drill-start").click();
    await expect(v).toHaveAttribute("data-drill-state","ready");
    await expect(v).toHaveAttribute("data-drill-card","0");

    const piano=v.locator(".dojo-keyboard"),svg=piano.locator("svg");
    const current=v.getByTestId("drill-card").first(), score=v.getByTestId("dojo-score");
    const hidden=async () => {
      await expect(svg).toBeVisible();
      await expect(piano.locator(".dojo-keyboard-head")).toHaveText(/鍵盤.*押している音だけ表示/);
      await expect(piano.locator(".dojo-keyboard-head")).not.toContainText(/左手|右手|このカードの音/);
      await expect(svg.locator("[data-midi-note]")).toHaveCount(49);
      await expect(svg.locator("title")).toHaveCount(0); // no per-key note or finger names
      await expect(score).toHaveAttribute("data-score-visible","false");
      await expect(score).toBeHidden();
      await expect(score.locator("svg")).toHaveCount(0);
      await expect(piano.locator(ANSWER)).toHaveCount(0);
      await expect(current.locator("[data-keys-roll],.keys-roll-note")).toHaveCount(0);
      await expect(v.getByTestId("drill-card").locator(".keys-roll-note")).toHaveCount(0);
      await expect(v.getByTestId("drill-card-notes")).toHaveText(["左 ?右 ?","左 ?右 ?","左 ?右 ?","左 ?右 ?"]);
    };
    await hidden();
    await expect(svg).toHaveAccessibleName(/49鍵.*お手本0音、押鍵中0音、ペダル保持0音/);
    await expect(svg.locator('[data-midi-note]:not([data-visual-state="idle"])')).toHaveCount(0);
    await expect(v.getByTestId("drill-card-name")).toHaveText(["C","Am7","FΔ7","G7"]);
    const notice=v.getByTestId("drill-cover");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("ヒント");
    const before=await visibleKeyboard(svg);
    const noticeBox=await notice.boundingBox();
    expect(noticeBox!.y+noticeBox!.height).toBeLessThanOrEqual(before.svg.top);
    expect(before.svg.height).toBeGreaterThanOrEqual(100);
    expect(before.svg.width).toBeGreaterThanOrEqual(width-40);
    expect(before.vertical).toBeLessThanOrEqual(1);
    expect(before.scrollTop).toBe(0);
    for(const key of [before.svg,before.first,before.last]){
      expect(key.clipped).toBeLessThanOrEqual(1);
      expect(key.hit).toBe(true);
    }

    // The keyboard monitors only our real event. This non-answer note neither
    // marks a result on the keyboard nor leaks an answer or advances the drill.
    const emit=(on: boolean)=>page.evaluate(({on,pitch})=>(window as unknown as {__p12Midi:MidiControl}).__p12Midi.emit([pitch],on,0),{on,pitch:PITCH});
    await emit(true);
    await expect(svg).toHaveAccessibleName(/お手本0音、押鍵中1音/);
    await expect(svg.locator('[data-visual-state="held-foreign"]')).toHaveCount(0);
    await expect(v).toHaveAttribute("data-drill-card","0");
    await hidden();
    await emit(false);
    await expect(svg).toHaveAccessibleName(/お手本0音、押鍵中0音/);

    const hint=v.getByTestId("drill-hint");
    await hint.focus();
    await expect(hint).toBeFocused();
    await hint.press("Space");
    await expect(v).toHaveAttribute("data-drill-hinted","true");
    await expect(notice).toHaveCount(0);
    await expect(score).toHaveAttribute("data-score-visible","true");
    await expect(score.locator("svg")).toBeVisible();
    await expect(current.locator(".keys-roll-note")).toHaveCount(4);
    await expect(piano.locator("[data-studio-guide]")).toHaveCount(4);
    await expect(v.getByTestId("drill-card").nth(1).locator(".keys-roll-note")).toHaveCount(0);
    expect(await score.locator("[data-score-midi]").evaluateAll(nodes => nodes.map(e=>Number(e.getAttribute("data-score-midi"))).sort((a,b)=>a-b)))
      .toEqual([48,67,72,76]);
    const after=await visibleKeyboard(svg);
    for (const key of [after.svg,after.first,after.last]) {
      expect(key.clipped).toBeLessThanOrEqual(1);
      expect(key.hit).toBe(true);
    }
    expect(after.vertical).toBeLessThanOrEqual(1);
    expect(after.scrollTop).toBe(0);
    expect(Math.abs(after.svg.top-before.svg.top), JSON.stringify({before,after})).toBeLessThanOrEqual(1);
    expect(Math.abs(after.svg.height-before.svg.height)).toBeLessThanOrEqual(1);
    await expect(v).toHaveAttribute("data-drill-card","0");
  });
}
