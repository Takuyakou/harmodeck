import { expect, test, type Page } from "@playwright/test";
import { drillId, openQueue, playLap, result, secondDrillId, secondUnitId, stage, unitId } from "./helpers/labTestSave";

async function forward(page:Page, nextPhase:string, count?:string) {
  const next=page.getByTestId("harmony-lab-phase");
  if (await result(page).isVisible()) {
    const continueButton=result(page).getByTestId("harmony-lab-continue");
    if (await continueButton.isVisible()) await continueButton.click();
  }
  await expect(next).toHaveAttribute("data-phase",nextPhase);
  if (count) await expect(next).toContainText(count);
}
for (const [width,height] of [[1440,900],[768,640]] as const) {
  test(`Paper: actual accepted Check and Review queue labels remain readable at ${width}×${height}`,async({page},info)=>{
    const {actualKey}=await openQueue(page,"check",2,"none");
    await page.setViewportSize({width,height});
    await playLap(page,unitId,drillId,actualKey);
    await expect(result(page)).toBeVisible();
    await forward(page,"check","腕試し 2/2");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("F♯");
    await stage(page).getByTestId("harmony-lab-reveal-toggle").click();
    await playLap(page,secondUnitId,secondDrillId,6);
    await expect(result(page)).toBeVisible();
    await forward(page,"review-guide");
    await playLap(page,secondUnitId,secondDrillId,6);
    // The existing auto-next still handles the guide phase.
    await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase","review-recall",{timeout:8000});
    await playLap(page,secondUnitId,secondDrillId,6);
    await expect(result(page).getByTestId("harmony-lab-clear-detail")).toHaveText("合格 1・復習 1");
    const list=result(page).getByTestId("harmony-lab-queue-summary");
    const rows=list.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute("data-passed","true");
    await expect(rows.nth(1)).toHaveAttribute("data-passed","false");
    await expect(rows.nth(0).locator("b")).toHaveText("合格");
    await expect(rows.nth(1).locator("b")).toHaveText("復習");
    const ink=await rows.evaluateAll(items=>{
      const canvas=document.createElement("canvas");canvas.width=canvas.height=1;
      const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
      const paint=(color:string)=>{ctx.fillStyle=color;ctx.fillRect(0,0,1,1);};
      const lum=()=>{
        const rgb=[...ctx.getImageData(0,0,1,1).data].slice(0,3);
        return rgb.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
          .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i]!,0);
      };
      return items.flatMap(item=>[item,item.querySelector("b")!].map(node=>{
        const tree=[];for(let e:Element|null=node;e;e=e.parentElement)tree.unshift(e);
        ctx.clearRect(0,0,1,1);paint("#fff");for(const e of tree)paint(getComputedStyle(e).backgroundColor);
        const bg=lum();
        ctx.clearRect(0,0,1,1);paint(getComputedStyle(node).color);const fg=lum();
        return {word:node.textContent,contrast:(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)};
      }));
    });
    expect(Math.min(...ink.map(item=>item.contrast))).toBeGreaterThanOrEqual(4.5);
    for (const row of await rows.all()) await expect(row).toBeInViewport({ratio:1});
    const back=result(page).getByTestId("harmony-lab-queue-back");
    await back.focus();await expect(back).toBeFocused();
    await info.attach("completed-queue-paper-ink",{body:JSON.stringify(ink),contentType:"application/json"});
    await page.screenshot({path:info.outputPath("completed-queue-paper-contrast.png")});
    await back.press("Enter");
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  });
}
