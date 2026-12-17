import { expect, type Page } from "@playwright/test";
import {
  DAY_KEYS1, DAY_KEYS2, DRILL1, DRILL2, HARMONY_DATA_KEY, UNIT1, UNIT2, expectPhase,
  harmonyFile, openHarmonyMap, pass, record, type V420Record,
} from "./harmonyV420";

export { DRILL1, UNIT1, openHarmonyMap, playChord, playLap, stepsOf } from "./harmonyV420";
export type QueuePhase = "delay" | "check";
export type Failure = "none" | "refuse" | "lose-readback";
export const unitId = UNIT1.unitId;
export const drillId = DRILL1.drillId;
export const secondUnitId = UNIT2.unitId;
export const secondDrillId = DRILL2.drillId;
const dataKey = HARMONY_DATA_KEY;
interface LabDoc { revision: number; units: Record<string, { drills: Record<string,V420Record> }>; lastResume?: { unitId: string; drillId: string; key: number } }
interface CanonicalWrite { kind: "pass" | "review" | "other"; revision: number; raw: string }
interface Observation {
  armed: boolean; refused: number; lostReadback: number; lostNextRead: boolean; attempted: string[]; writes: CanonicalWrite[];
  raw: string; temp: string | null;
}

export const snapshot = (page: Page) => page.evaluate(() => {
  return (window as unknown as { __observeLabQueue: () => Observation }).__observeLabQueue();
});
export const documentOf = (observation: Observation): LabDoc => JSON.parse(observation.raw) as LabDoc;
export const savedDrill = (observation: Observation) => documentOf(observation).units[unitId]!.drills[drillId]!;
export const passCount = (observation: Observation, phase: QueuePhase) =>
  (savedDrill(observation).passes ?? []).filter(item => item.kind === phase).length;

export const stage = (page: Page) => page.getByTestId("harmony-lab-view");
export const result = (page: Page) => stage(page).and(page.locator('[data-result-screen="true"]'));

export async function openQueue(page: Page, phase: QueuePhase, total: 1 | 2, failure: Failure, standalone = false) {
  await page.setViewportSize({ width: 768, height: 640 });
  const dates = [7, 6].map(days => new Date(Date.now() - days * 86_400_000).toISOString());
  const firstRecord = (at: string, keys: readonly number[]) => record({
    passes: [...keys.map(key => pass(key, "same-day", at)), ...(phase === "check" ? [pass(0, "delay", at)] : [])],
    sameDayCompletedAt: at,
    ...(phase === "check" ? { masteredAt: at, checkedAt: at } : { delayFrom: at, delayKey: 0 }),
  });
  const seed = harmonyFile({
    [unitId]: { [drillId]: firstRecord(dates[0]!, DAY_KEYS1) },
    ...(total === 2 ? { [secondUnitId]: { [secondDrillId]: firstRecord(dates[1]!, DAY_KEYS2) } } : {}),
  }, { fileVersion: 3, tenTriadKeys: {}, loop24Keys: {} });
  await page.addInitScript(({ dataKey, unitId, drillId, phase, failure, seed }) => {
    if (localStorage.getItem(dataKey) === null) localStorage.setItem(dataKey, JSON.stringify(seed));
    localStorage.setItem("loop-vault:harmony-lab-flow:v1", '{"auto":true}');
    localStorage.setItem("loop-vault:app-skin:v1", "paper");
    const state = { armed: false, refused: 0, lostReadback: 0, lostNextRead: false, attempted: [] as string[], writes: [] as CanonicalWrite[] };
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    Object.assign(window, {
      __armLabQueueFault: () => { state.armed = true; },
      __observeLabQueue: () => ({ ...state, raw: read.call(localStorage, dataKey), temp: read.call(localStorage, dataKey.replace(/data$/, "tmp")) }),
    });
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && key === dataKey && state.lostNextRead) {
        state.lostNextRead = false;
        state.lostReadback += 1;
        throw new DOMException("isolated Lab after-commit readback lost", "UnknownError");
      }
      return read.call(this, key);
    };
    Storage.prototype.setItem = function (key, raw) {
      if (this !== localStorage || key !== dataKey || !state.armed) return write.call(this, key, raw);
      const before = JSON.parse(read.call(this, key) ?? "{}") as Partial<LabDoc>;
      const candidate = JSON.parse(raw) as LabDoc;
      const old = before.units?.[unitId]?.drills[drillId];
      const next = candidate.units?.[unitId]?.drills[drillId];
      const count = (row: V420Record | undefined) => (row?.passes ?? []).filter(item => item.kind === phase).length;
      const kind = count(next) > count(old) ? "pass" : next?.review && !old?.review ? "review" : "other";
      if (kind === "pass") {
        state.attempted.push(raw);
        if (failure === "refuse" && state.refused === 0) {
          state.refused += 1;
          throw new DOMException("isolated Lab precommit refusal", "QuotaExceededError");
        }
      }
      write.call(this, key, raw);
      state.writes.push({ kind, revision: candidate.revision, raw });
      if (kind === "pass" && failure === "lose-readback" && state.lostReadback === 0) state.lostNextRead = true;
    };
  }, { dataKey, unitId, drillId, phase, failure, seed });
  await openHarmonyMap(page);
  await page.getByTestId(standalone ? `harmony-lab-unit-${unitId}` : phase === "delay" ? "harmony-lab-map-today-start" : "harmony-lab-map-check").click();
  await expectPhase(page, phase);
  const header = page.getByTestId("harmony-lab-phase");
  const heading = phase === "delay" ? "今日の確認" : "腕試し";
  const actualKey = phase === "delay" ? 0 : 6;
  if (!standalone) await expect(header).toContainText(`${heading} 1/${total}`);
  // Opening a question legitimately saves resume metadata. Measure after that unrelated commit,
  // not against the pre-navigation seed. Observe the actual scheduler's key as well.
  await expect.poll(async () => documentOf(await snapshot(page)).lastResume).toMatchObject({
    unitId, drillId, key: actualKey,
  });
  const before = await snapshot(page);
  await page.evaluate(() => (window as unknown as { __armLabQueueFault: () => void }).__armLabQueueFault());
  return { before, actualKey, heading };
}

export async function leaveMap(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

export async function ensureNoAutomaticQuestion(page: Page, heading: string) {
  const next = page.getByTestId("harmony-lab-phase").filter({ hasText: heading+" 2/2" });
  let advanced = true;
  try { await next.waitFor({ timeout: 3000 }); }
  catch (error) { if (!(error instanceof Error) || error.name !== "TimeoutError") throw error; advanced = false; }
  expect(advanced, "a refused save must not let the existing 2600ms auto-next countdown advance").toBe(false);
}
