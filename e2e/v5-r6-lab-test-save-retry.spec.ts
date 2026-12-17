import { expect, test } from "@playwright/test";
import {
  documentOf, drillId, ensureNoAutomaticQuestion, leaveMap, openHarmonyMap, openQueue, passCount, playLap,
  result, savedDrill, snapshot, stage, unitId,
} from "./helpers/labTestSave";

for (const standalone of [true,false]) {
  test(`Paper Lab: retry the same completed ${standalone ? "direct test" : "queued question"} once after precommit refusal`, async ({page},info) => {
    const {before,actualKey,heading}=await openQueue(page,"delay",standalone?1:2,"refuse",standalone);
    await playLap(page,unitId,drillId,actualKey);
    const view=result(page), retry=view.getByTestId("harmony-lab-test-save-retry");
    await expect(view.getByRole("status")).toContainText("記録の保存を確認できませんでした");
    await expect(view).not.toContainText("習得しました");
    await expect(view.getByTestId("harmony-lab-continue")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-queue-summary")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-result-next")).toHaveCount(0);
    if (!standalone) await ensureNoAutomaticQuestion(page,heading);
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await page.keyboard.press("Enter");
    await expect(view.getByRole("status")).toBeVisible();
    const refused=await snapshot(page);
    expect(refused.refused).toBe(1);
    expect(refused.raw).toBe(before.raw);
    expect(refused.writes).toHaveLength(0);
    expect(refused.attempted).toHaveLength(1);
    expect(refused.temp).toBeNull();
    await page.screenshot({path:info.outputPath("lab-test-save-before-retry.png")});

    await retry.evaluate(el => el.addEventListener("click", () => (el as HTMLButtonElement).click(), {once:true}));
    await retry.press("Enter");
    await expect(view).toContainText("習得しました");
    await expect(retry).toHaveCount(0);
    const saved=await snapshot(page);
    expect(saved.raw).toBe(refused.attempted[0]);
    expect(saved.attempted).toEqual([refused.attempted[0],refused.attempted[0]]);
    expect(saved.writes.map(w=>w.kind)).toEqual(["pass"]);
    expect(docRevisionDelta(saved,before)).toBe(1);
    expect(passCount(saved,"delay")).toBe(1);
    expect(savedDrill(saved).passes?.slice(0,-1)).toEqual(savedDrill(before).passes);
    const added=savedDrill(saved).passes!.at(-1)!;
    expect(added).toMatchObject({kind:"delay",key:actualKey});
    expect(savedDrill(saved).masteredAt).toBe(added.at);
    expect(savedDrill(saved).checkedAt).toBe(added.at);
    expect(savedDrill(saved).sameDayCompletedAt).toBe(savedDrill(before).sameDayCompletedAt);
    expect(savedDrill(saved).delayFrom).toBeUndefined();
    expect(savedDrill(saved).delayKey).toBeUndefined();
    expect(savedDrill(saved).review).toBeUndefined();
    await page.screenshot({path:info.outputPath("lab-test-save-after-retry.png")});
    if (standalone) {
      await expect(view.getByTestId("harmony-lab-result-chords").getByRole("button")).toHaveText(["C","F","C"]);
      await expect(view.getByRole("heading",{level:2})).toBeFocused();
      await view.getByTestId("harmony-lab-continue").press("Enter");
      await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
      expect((await snapshot(page)).raw).toBe(saved.raw);
      await openHarmonyMap(page);
      const reopened = await snapshot(page);
      expect(reopened.raw).toBe(saved.raw);
      expect(savedDrill(reopened).masteredAt).toBe(added.at);
      expect(savedDrill(reopened).delayFrom).toBeUndefined();
    } else {
      await view.getByTestId("harmony-lab-continue").click();
      await expect(page.getByTestId("harmony-lab-phase")).toContainText(heading+" 2/2");
    }
    await info.attach("acknowledged-lap-audit",{body:JSON.stringify({before,refused,saved}),contentType:"application/json"});
  });
}
const docRevisionDelta = (current: Awaited<ReturnType<typeof snapshot>>, previous: Awaited<ReturnType<typeof snapshot>>) =>
  documentOf(current).revision-documentOf(previous).revision;

test("Paper queued Check: Retry acknowledges a physically committed lap and advances no storage revision",async({page},info)=>{
  const {before,actualKey}=await openQueue(page,"check",1,"lose-readback");
  await playLap(page,unitId,drillId,actualKey);
  const view=result(page), retry=view.getByTestId("harmony-lab-test-save-retry");
  await expect(retry).toBeEnabled();
  await expect(view.getByTestId("harmony-lab-queue-summary")).toHaveCount(0);
  const unknown=await snapshot(page);
  expect(unknown.lostReadback).toBe(1);
  expect(unknown.raw).toBe(unknown.attempted[0]);
  expect(unknown.writes.map(w=>w.kind)).toEqual(["pass"]);
  expect(docRevisionDelta(unknown,before)).toBe(1);
  await retry.click();
  await expect(view.getByTestId("harmony-lab-clear-detail")).toHaveText("合格 1・復習 0");
  await expect(view.getByTestId("harmony-lab-queue-summary").getByRole("listitem")).toHaveCount(1);
  await expect(retry).toHaveCount(0);
  expect((await snapshot(page)).raw).toBe(unknown.raw);
  await leaveMap(page);
  const after=await snapshot(page);
  expect(after.raw).toBe(unknown.raw);
  expect(after.writes.map(w=>w.kind)).toEqual(["pass"]);
  expect(after.attempted).toHaveLength(1);
  expect(passCount(after,"check")).toBe(1);
  expect(savedDrill(after).review).toBeUndefined();
  await info.attach("check-acknowledgement-audit",{body:JSON.stringify({before,unknown,after}),contentType:"application/json"});
});

// This pending result cannot promote a second queue item via physical keys or its ordinary visible action.
test("Paper queued Check: return from an unacknowledged save keeps the previous record and original queue entry",async({page})=>{
  const {before,actualKey}=await openQueue(page,"check",1,"refuse");
  await playLap(page,unitId,drillId,actualKey);
  const view=result(page);
  await expect(view.getByTestId("harmony-lab-test-save-retry")).toBeEnabled();
  await expect(view).not.toContainText("合格 1・復習 0");
  await view.getByTestId("harmony-lab-test-save-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  const after=await snapshot(page);
  expect(after.refused).toBe(1);
  expect(after.raw).toBe(before.raw);
  expect(after.writes).toHaveLength(0);
  await expect(stage(page)).toHaveCount(0);
});
