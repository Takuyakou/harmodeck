import {test,expect,type Page} from '@playwright/test';
import {openMaster,root,startTurn,stopTurn} from './helpers/master251Loop';

/**
 * P29-01 §5-2: at 1280x720 the keyboard's bottom stays inside the window on all four faces of the screen —
 * まわす with the staff off and on, つかむ, ためす — and nothing has to be scrolled to reach it.
 * The same geometry is checked at 1440x900.
 */
interface Geometry {
 readonly viewport: {width: number; height: number};
 readonly documentOverflow: number;
 readonly main: {overflow: number; scrollTop: number};
 readonly keyboard: {top: number; bottom: number; height: number};
 readonly keys: {top: number; bottom: number; height: number} | null;
 readonly staff: {top: number; bottom: number} | null;
 readonly scrollers: Array<{name: string; overflowY: number; overflowX: number}>;
}

async function geometry(page: Page): Promise<Geometry> {
 return page.evaluate(() => {
  const box = (selector: string) => {
   const element = document.querySelector(selector);
   if (!element) return null;
   const rect = element.getBoundingClientRect();
   return {top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height)};
  };
  const scrollers = [...document.querySelectorAll<HTMLElement>('#main-content, #main-content *')]
   .filter((element) => ['auto', 'scroll'].includes(getComputedStyle(element).overflowY) && element.getBoundingClientRect().height > 0)
   .map((element) => ({
    name: `${element.tagName.toLowerCase()}.${(element.className || '').toString().split(' ').filter(Boolean).slice(0, 2).join('.')}`,
    overflowY: element.scrollHeight - element.clientHeight,
    overflowX: element.scrollWidth - element.clientWidth,
   }))
   .filter((entry) => entry.overflowY > 1 || entry.overflowX > 1);
  const main = document.getElementById('main-content')!;
  return {
   viewport: {width: innerWidth, height: innerHeight},
   documentOverflow: document.documentElement.scrollHeight - innerHeight,
   main: {overflow: main.scrollHeight - main.clientHeight, scrollTop: main.scrollTop},
   keyboard: box('.p29-keyboard')!,
   keys: box('.p29-keyboard svg'),
   staff: box('.p29-staff'),
   scrollers,
  };
 });

}

function expectFits(label: string, measured: Geometry) {
 // The keyboard's bottom — the last thing a player needs — is inside the window.
 expect(measured.keyboard.bottom, `${label}: keyboard bottom inside ${measured.viewport.height}`).toBeLessThanOrEqual(measured.viewport.height);
 expect(measured.keyboard.top, `${label}: keyboard top is on screen`).toBeGreaterThanOrEqual(0);
 expect(measured.keys?.bottom ?? 0, `${label}: keys inside the window`).toBeLessThanOrEqual(measured.viewport.height);
 // No page-level vertical overflow, and the main scroller is not asked to scroll.
 expect(measured.documentOverflow, `${label}: document does not overflow`).toBeLessThanOrEqual(0);
 expect(measured.main.overflow, `${label}: main content does not overflow`).toBeLessThanOrEqual(1);
 expect(measured.main.scrollTop, `${label}: main content is not scrolled`).toBe(0);
 // Any remaining scroller belongs to the staff's own score scroller (it scrolls by design).
 expect(measured.scrollers.filter((entry) => !entry.name.includes('dojo-score')), `${label}: no stray scrollers ${JSON.stringify(measured.scrollers)}`).toEqual([]);
}

for (const size of [{width: 1280, height: 720}, {width: 1440, height: 900}]) {
 test(`Master UI ${size.width}x${size.height} keeps the keyboard's bottom in the window on all four faces`, async ({page}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(size);

  // まわす with the staff off (the default face).
  await openMaster(page, { prefs: { staffVisible: false } });
  await expect(root(page)).toHaveAttribute('data-tab', 'turn');
  const turnOff = await geometry(page);
  console.log('P29-01 geometry', size.width, size.height, 'turn-off', JSON.stringify(turnOff));
  expectFits(`${size.width}x${size.height} turn staff off`, turnOff);
  expect(turnOff.staff).toBeNull();
  // The keyboard is the same instrument on every face (a 128px key bed), not a shrunken one.
  expect(turnOff.keys!.height).toBeGreaterThanOrEqual(100);

  // まわす with the staff on: the five-line staff must not push the keys out of the window.
  await page.getByTestId('master251-staffVisible').click();
  await expect(page.getByTestId('master251-staff')).toBeVisible();
  const turnOn = await geometry(page);
  console.log('P29-01 geometry', size.width, size.height, 'turn-on', JSON.stringify(turnOn));
  expectFits(`${size.width}x${size.height} turn staff on`, turnOn);
  expect(turnOn.staff!.bottom).toBeLessThanOrEqual(turnOn.keyboard.top + 1);

  // つかむ: its staff is on from the start.
  await page.getByTestId('master251-tab-grab').click();
  await expect(root(page)).toHaveAttribute('data-tab', 'grab');
  await expect(page.getByTestId('master251-grab-staff-view')).toBeVisible();
  const grab = await geometry(page);
  console.log('P29-01 geometry', size.width, size.height, 'grab', JSON.stringify(grab));
  expectFits(`${size.width}x${size.height} grab`, grab);

  // ためす: the 48-cell map, then one test lap with its keyboard.
  await page.getByTestId('master251-tab-test').click();
  await expect(root(page)).toHaveAttribute('data-tab', 'test');
  await expect(page.locator('.p29-cell')).toHaveCount(48);
  const map = await geometry(page);
  expect(map.documentOverflow).toBeLessThanOrEqual(0);
  expect(map.main.overflow).toBeLessThanOrEqual(1);
  await page.getByTestId('master251-matrix-A:0').click();
  await expect(page.getByTestId('master251-test-beats')).toBeVisible();
  const testing = await geometry(page);
  console.log('P29-01 geometry', size.width, size.height, 'test', JSON.stringify(testing));
  expectFits(`${size.width}x${size.height} test`, testing);
  await page.getByTestId('master251-test-cancel').click();
  await expect(page.locator('.p29-cell')).toHaveCount(48);
 });
}

test('Master UI keeps one keyboard position while まわす plays, stops and the Form changes', async ({page}) => {
 test.setTimeout(90_000);
 await page.setViewportSize({ width: 1280, height: 720 });
 await openMaster(page, { prefs: { routeId: 'fourth', bpm: 120 } });
 const before = await geometry(page);
 await startTurn(page);
 await page.waitForTimeout(600);
 const playing = await geometry(page);
 expect(playing.keyboard.top).toBe(before.keyboard.top);
 expectFits('1280x720 turn playing', playing);
 await stopTurn(page);
 expect((await geometry(page)).keyboard.top).toBe(before.keyboard.top);
 for (const form of ['B', 'C', 'D', 'A'] as const) {
  await page.getByTestId(`master251-form-${form}`).click();
  expect((await geometry(page)).keyboard.top).toBe(before.keyboard.top);
  expectFits(`1280x720 turn Form ${form}`, await geometry(page));
 }
});

test('Master UI: まわす shows the twelve keys but only つかむ and ためす can jump with them', async ({page}) => {
 await openMaster(page);
 const items = page.getByTestId('master251-key12');
 await expect(items).toHaveCount(12);
 // まわす: position display only.
 for (const item of await items.all()) expect(await item.evaluate((element) => element.tagName)).toBe('SPAN');
 const texts = await items.evaluateAll((list) => list.map((item) => item.textContent));
 expect(texts).toEqual(['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B']);
 await expect(items.first()).toHaveAttribute('aria-label', /まだ|学習中|学習済み/);
 // つかむ: the same twelve keys are buttons and move the Form's key.
 await page.getByTestId('master251-tab-grab').click();
 for (const item of await items.all()) expect(await item.evaluate((element) => element.tagName)).toBe('BUTTON');
 await items.nth(6).click();
 await expect(root(page)).toHaveAttribute('data-cell', 'A:6');
 await expect(page.locator('.p29-key-big')).toHaveText('Key F#');
 // ためす: the map is the entrance; the chosen cell's own Form is what the one-key test runs on.
 await page.getByTestId('master251-tab-test').click();
 await expect(page.getByTestId('master251-matrix')).toBeVisible();
 await page.getByTestId('master251-matrix-C:6').click();
 await expect(root(page)).toHaveAttribute('data-cell', 'C:6');
 await expect(page.getByTestId('master251-test-title')).toContainText('Form C');
});

test('Master UI: a tab change stops the loop and keeps the matrices state of the records', async ({page}) => {
 await openMaster(page, { prefs: { bpm: 120 } });
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await page.getByTestId('master251-tab-grab').click();
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await page.getByTestId('master251-tab-turn').click();
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await expect(page.getByTestId('master251-play')).toContainText('ループ開始');
});
