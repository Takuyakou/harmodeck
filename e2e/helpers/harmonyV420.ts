import { expect, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./p12";
import { getAllUnits, getDrillSpec } from "../../src/domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey } from "../../src/domain/harmonyLab/types";

/**
 * V420: the shared vocabulary of the new Harmony Lab e2e — the record v2 seed, opening the map / a unit / a phase,
 * and playing a lap through `__p12Midi` exactly as FLOW-01 does.
 */
export const HARMONY_DATA_KEY = "loop-vault:harmony-lab-v1:data";
export const HARMONY_AUTO_KEY = "loop-vault:harmony-lab-flow:v1";

export interface V420Pass { readonly key: number; readonly at: string; readonly kind: "same-day" | "delay" | "review" | "check" }
export interface V420Record {
  readonly guidedDoneKeys?: readonly number[];
  readonly recallDoneKeys?: readonly number[];
  readonly passes?: readonly V420Pass[];
  readonly sameDayCompletedAt?: string;
  readonly delayFrom?: string;
  readonly delayKey?: number;
  readonly masteredAt?: string;
  readonly checkedAt?: string;
  readonly review?: { readonly key: number; readonly since: string };
  readonly freePracticedAt?: string;
  readonly lastKey?: number;
  readonly lastMode?: "guided" | "recall";
  readonly lastPracticedAt?: string;
}

export const record = (overrides: V420Record = {}): V420Record => ({ guidedDoneKeys: [], recallDoneKeys: [], passes: [], ...overrides });
export const pass = (key: number, kind: V420Pass["kind"], at: string): V420Pass => ({ key, kind, at });

/** A v2 file: `drills` is unitId -> drillId -> record. */
export function harmonyFile(drills: Readonly<Record<string, Readonly<Record<string, V420Record>>>>, extra: Record<string, unknown> = {}) {
  return {
    app: "loopvault-harmony-lab",
    fileVersion: 2,
    version: 1,
    contentVersion: 1,
    revision: 1,
    units: Object.fromEntries(Object.entries(drills).map(([unitId, entries]) => [unitId, { drills: entries }])),
    circleOfFifthsKeys: {},
    ...extra,
  };
}

export async function seedHarmony(page: Page, file: unknown, options: { readonly auto?: boolean } = {}): Promise<void> {
  await page.addInitScript(({ dataKey, autoKey, file, auto }) => {
    window.localStorage.setItem(dataKey, JSON.stringify(file));
    if (auto !== undefined) window.localStorage.setItem(autoKey, JSON.stringify({ auto }));
  }, { dataKey: HARMONY_DATA_KEY, autoKey: HARMONY_AUTO_KEY, file, auto: options.auto ?? false });
}

export async function openHarmonyMap(page: Page): Promise<void> {
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

export async function openUnit(page: Page, unitId: string): Promise<void> {
  await page.getByTestId(`harmony-lab-unit-${unitId}`).click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
}

export async function expectPhase(page: Page, phase: string): Promise<void> {
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", phase, { timeout: 15_000 });
}

export async function emit(page: Page, notes: readonly number[], on = true): Promise<void> {
  await page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([...notes], on), { notes, on });
}

export async function playChord(page: Page, notes: readonly number[]): Promise<void> {
  await emit(page, notes, true);
  await page.waitForTimeout(150);
  await emit(page, notes, false);
  await page.waitForTimeout(120);
}

export const stepsOf = (unitId: string, drillId: string, key: number) => getDrillSpec(unitId, drillId, key as HarmonyKey)!.steps;

/**
 * Mirrors `sameDayKeys` in `src/domain/harmonyLab/progress.ts`. The e2e loader cannot import that module: it reaches
 * `guidedCourse/review.ts` and the JSON bank, which Node refuses without an import attribute.
 */
const SECOND_KEY_ROTATION = [3, 9, 8, 4, 1, 11] as const;
export function sameDayKeys(unitId: string, drillId: string): readonly [number, number] {
  const all = getAllUnits().flatMap((unit) => unit.drills);
  const index = Math.max(0, all.findIndex((drill) => drill.unitId === unitId && drill.drillId === drillId));
  return [all[index]?.defaultKeys[0] ?? 0, SECOND_KEY_ROTATION[index % SECOND_KEY_ROTATION.length]!];
}

export async function playLap(page: Page, unitId: string, drillId: string, key: number): Promise<void> {
  for (const step of stepsOf(unitId, drillId, key)) await playChord(page, step.expectedVoicing);
}

/** One miss on the current card: an extra sound held past the 220ms settle. Release with `releaseNotes`. */
export async function holdMiss(page: Page, notes: readonly number[]): Promise<void> {
  await emit(page, notes, true);
  await page.waitForTimeout(320);
}

export async function releaseNotes(page: Page, notes: readonly number[]): Promise<void> {
  await emit(page, notes, false);
  await page.waitForTimeout(120);
}

export async function missOnce(page: Page, notes: readonly number[]): Promise<void> {
  await holdMiss(page, notes);
  await releaseNotes(page, notes);
}

export const pageOverflow = (page: Page) => page.evaluate(() => {
  const main = document.getElementById("main-content")!;
  return main.scrollHeight - main.clientHeight;
});

export const harmonyFileOf = (page: Page) => page.evaluate((dataKey) => {
  const raw = window.localStorage.getItem(dataKey);
  return raw === null ? null : JSON.parse(raw) as { fileVersion: number; units: Record<string, { drills: Record<string, V420Record> }> };
}, HARMONY_DATA_KEY);

export const UNIT1 = getAllUnits()[0]!;
export const DRILL1 = UNIT1.drills[0]!;
export const DAY_KEYS1 = sameDayKeys(UNIT1.unitId, DRILL1.drillId);
export const UNIT2 = getAllUnits()[1]!;
export const DRILL2 = UNIT2.drills[0]!;
export const DAY_KEYS2 = sameDayKeys(UNIT2.unitId, DRILL2.drillId);

/** All of a unit's drills except `drillId` look mastered (so the last pass makes the unit 習得済み). */
export function masteredSiblings(unit: typeof UNIT1, drillId: string, at: string): Readonly<Record<string, V420Record>> {
  return Object.fromEntries(unit.drills
    .filter((drill) => drill.drillId !== drillId)
    .map((drill) => {
      const keys = sameDayKeys(unit.unitId, drill.drillId);
      return [drill.drillId, record({
        passes: [pass(keys[0], "same-day", at), pass(keys[1], "same-day", at), pass(0, "delay", at)],
        sameDayCompletedAt: at, masteredAt: at, checkedAt: at,
      })];
    }));
}

/** An extra MIDI note no chord of the drill allows (for the miss tests). */
export function extraNoteFor(unitId: string, drillId: string, key: number): number {
  const step = stepsOf(unitId, drillId, key)[0]!;
  const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
  const pc = Array.from({ length: 12 }, (_, index) => index).find((value) => !allowed.has(value))!;
  return 60 + pc;
}
