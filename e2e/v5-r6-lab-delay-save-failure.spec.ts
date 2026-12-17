import { expect, test, type Page } from "@playwright/test";
import {
  DAY_KEYS1, DRILL1, HARMONY_DATA_KEY, UNIT1, expectPhase, harmonyFile, openHarmonyMap, openUnit,
  pass, playChord, playLap, record, stepsOf, type V420Record,
} from "./helpers/harmonyV420";

type LabDocument = {
  revision: number;
  lastResume?: { unitId: string; drillId: string; key: number };
  units: Record<string, { drills: Record<string,V420Record> }>;
};
type Audit = {
  raw: string; temp: string | null; reads: number; attempted: string[]; accepted: string[];
};
const unitId = UNIT1.unitId;
const drillId = DRILL1.drillId;
const doc = (audit: Audit) => JSON.parse(audit.raw) as LabDocument;
const drillOf = (audit: Audit) => doc(audit).units[unitId]!.drills[drillId]!;
const snapshot = (page: Page) => page.evaluate(() =>
  (window as unknown as { __labDirectSaveAudit: () => Audit }).__labDirectSaveAudit());
const phase = (page: Page) => page.getByTestId("harmony-lab-view");
const map = (page: Page) => page.getByTestId("harmony-lab-map");
const unit = (page: Page) => map(page).getByTestId("harmony-lab-unit-"+unitId);

async function openLaterDay(page: Page, reject: boolean) {
  const date = new Date(Date.now() - 5 * 86_400_000).toISOString();
  const seed = harmonyFile({ [unitId]: {
    [drillId]: record({ passes: DAY_KEYS1.map(key => pass(key, "same-day", date)), sameDayCompletedAt: date, delayFrom: date, delayKey: 0 }),
  } }, { fileVersion: 3, tenTriadKeys: {}, loop24Keys: {} });
  await page.addInitScript(({ key, unitId, drillId, reject, seed }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(seed));
    localStorage.setItem("loop-vault:harmony-lab-flow:v1", '{"auto":true}');
    localStorage.setItem("loop-vault:app-skin:v1", "paper");
    const nativeRead = Storage.prototype.getItem;
    const nativeWrite = Storage.prototype.setItem;
    const attempted: string[] = [], accepted: string[] = [];
    let armed = false, reads = 0;
    Object.assign(window, {
      __armLabDirectSave: () => { armed = true; },
      __labDirectSaveAudit: () => ({ attempted, accepted, reads, raw: nativeRead.call(localStorage, key), temp: nativeRead.call(localStorage, key.replace(/data$/, "tmp")) }),
    });
    Storage.prototype.getItem = function (name) {
      if (armed && this === localStorage && name === key) reads += 1;
      return nativeRead.call(this, name);
    };
    Storage.prototype.setItem = function (name, contents) {
      if (!armed || this !== localStorage || name !== key) return nativeWrite.call(this, name, contents);
      const candidate = (JSON.parse(contents) as LabDocument).units[unitId]!.drills[drillId]!;
      attempted.push(contents);
      if (reject && candidate.passes?.some(item => item.kind === "delay")) {
        throw new DOMException("synthetic canonical Lab write refused", "QuotaExceededError");
      }
      const result = nativeWrite.call(this, name, contents);
      accepted.push(contents);
      return result;
    };
  }, {key:HARMONY_DATA_KEY,unitId,drillId,reject,seed});
  await openHarmonyMap(page);
  await openUnit(page, unitId);
  await expectPhase(page, "delay");
  // Opening a genuine question has its own canonical resume write. It is not a lap.
  await expect.poll(async () => doc(await snapshot(page)).lastResume).toMatchObject({key:0,drillId,unitId});
  const before = await snapshot(page);
  await page.evaluate(() => (window as unknown as { __armLabDirectSave: () => void }).__armLabDirectSave());
  return { before, date };
}

async function leaveAndReadMap(page: Page) {
  const reads = (await snapshot(page)).reads;
  await page.keyboard.press("Escape");
  await expect(map(page)).toBeVisible();
  // The remounted Map queues a real repository load, rather than asserting against a stale in-memory snapshot.
  await expect.poll(async () => (await snapshot(page)).reads).toBeGreaterThan(reads);
}

for (const [width,height] of [[1440,900],[768,640]] as const) {
  test(`Lab: a rejected completed C–F–C does not turn into a failed test on Escape at ${width}×${height}`, async ({page},info) => {
    await page.setViewportSize({width,height});
    const {before,date} = await openLaterDay(page,true);
    await playLap(page,unitId,drillId,0);
    const view = phase(page);
    await expect(view).toHaveAttribute("data-result-screen","true");
    await expect(view.getByRole("status")).toContainText("記録の保存を確認できませんでした");
    const clear = view.getByTestId("harmony-lab-clear");
    await expect(clear).not.toContainText("習得しました");
    await expect(clear).not.toHaveAttribute("data-mastered","true");
    await expect(view.getByTestId("harmony-lab-result-chords")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-result-next")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-test-save-back")).toContainText("和声ラボへ戻る");
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await page.keyboard.press("Enter");
    await expect(view).toHaveAttribute("data-result-screen","true");

    const refused = await snapshot(page);
    expect(refused.raw).toBe(before.raw);
    expect(refused.temp).toBeNull();
    expect(refused.accepted).toHaveLength(0);
    expect(refused.attempted).toHaveLength(1);
    const candidate = JSON.parse(refused.attempted[0]!) as LabDocument;
    expect(candidate.revision).toBe(doc(before).revision+1);
    expect(candidate.units[unitId]!.drills[drillId]!.passes?.filter(item=>item.kind==="delay")).toHaveLength(1);
    await page.screenshot({path:info.outputPath("lab-refused-completed-result.png")});

    await leaveAndReadMap(page);
    await expect(unit(page)).toHaveAttribute("data-status","delay-ready");
    const after = await snapshot(page);
    expect(after.accepted).toHaveLength(0);
    expect(after.attempted).toEqual(refused.attempted);
    expect(after.raw).toBe(before.raw);
    expect(after.temp).toBeNull();
    expect(doc(after).revision).toBe(doc(before).revision);
    expect(drillOf(after).delayFrom).toBe(date);
    expect(drillOf(after).review).toBeUndefined();
    await openHarmonyMap(page);
    await expect(unit(page)).toHaveAttribute("data-status","delay-ready");
    const reload = await snapshot(page);
    expect(reload.raw).toBe(before.raw);
    expect(drillOf(reload).delayKey).toBe(0);
    expect(drillOf(reload).delayFrom).toBe(date);
    await info.attach("lab-canonical-write-audit",{body:JSON.stringify({ before, refused, after, reload }),contentType:"application/json"});
  });
}

test("Lab: intentionally leaving a genuinely started but unfinished delay writes exactly one failed lap",async ({page})=>{
  await page.setViewportSize({width:768,height:640});
  const {before}=await openLaterDay(page,false);
  await playChord(page,stepsOf(unitId,drillId,0)[0]!.expectedVoicing);
  await expect(phase(page).getByTestId("harmony-lab-card-1")).toHaveAttribute("data-current","true");
  expect((await snapshot(page)).raw).toBe(before.raw);
  await leaveAndReadMap(page);
  await expect(unit(page)).toHaveAttribute("data-status","review");
  const after=await snapshot(page);
  expect(after.attempted).toHaveLength(1);
  expect(after.accepted).toEqual(after.attempted);
  expect(after.raw).toBe(after.accepted[0]);
  expect(doc(after).revision).toBe(doc(before).revision+1);
  expect(drillOf(after).review?.key).toBe(0);
  expect(drillOf(after).delayFrom).toBeUndefined();
  expect(drillOf(after).passes).toEqual(drillOf(before).passes);
  expect(after.temp).toBeNull();
});
