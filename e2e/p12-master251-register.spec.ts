import {test,expect} from '@playwright/test';
import {masterKeyLabel} from '../src/views/chord-dojo/master251Feedback';
import {homeFixture} from './helpers/p12DojoHome';
import {emptyMaster,KEY_NAMES,type CellKey} from '../src/domain/master251/model';
import {targetForMasterRange} from '../src/domain/master251/register';
import {waitForP104Fixture} from './helpers/p12';
import {
 emit,learnAll,masterFile,openMaster,playLap,root,seedRecentMaster,startTurn,stopTurn,storedCell,totalAttempts,
 waitDegree,
} from './helpers/master251Loop';

/**
 * P12.2's range layer on the P29 loop: 原音域 and 1オクターブ下 are separate 48-cell banks, the lower range judges
 * exactly the lower notes it shows, and a range change during a lap abandons that lap instead of writing it to
 * either bank. The old study/recall scheduler is gone with the one-cell engine, so the home card's contract here
 * is its number and its height, not the old next-cell line.
 */

const at = '2026-10-01T00:00:00Z';

test('Master range: one lap writes to the bank of the range it was played in', async ({page}) => {
 await openMaster(page, { master: (master) => { learnAll(master, 'learning'); master.octaveDown = { version: 1, cells: structuredClone(master.cells) }; }, prefs: { guide: 'chord', routeId: 'single', bpm: 100 } });
 await startTurn(page);
 let played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0', 'original')).attempts).toBe(1);
 expect((await storedCell(page, 'A:0', 'octave-down')).attempts).toBe(0);
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);

 // 1オクターブ下: the loop now sounds and judges the lower answer.
 await page.getByLabel('Masterの音域').selectOption('octave-down');
 await expect(root(page)).toHaveAttribute('data-range', 'octave-down');
 await expect(root(page)).toHaveAttribute('data-cell', 'A:0');
 await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).master251.selectedRange, 'loop-vault:chord-dojo-txt-jazz-v1:data')).toBe('octave-down');
 await startTurn(page);
 played = await playLap(page);
 expect(await targetForMasterRange('A:0', 'octave-down').chords[0].notes).toEqual(targetForMasterRange('A:0').chords[0].notes.map((note) => note - 12));
 await expect.poll(async () => (await storedCell(page, 'A:0', 'octave-down')).attempts).toBe(1);
 expect((await storedCell(page, 'A:0', 'original')).attempts).toBe(1);
 expect((await storedCell(page, 'A:0', 'octave-down')).recent.at(-1)).toMatchObject({ ok: true, usedHint: false });
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
});

test('Master range: the lower range refuses the original octave and makes the shown lower answer the judge', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 100 } });
 await page.getByLabel('Masterの音域').selectOption('octave-down');
 await expect(root(page)).toHaveAttribute('data-range', 'octave-down');
 const original = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, original.chords[0].notes);
 // The right pitch classes one octave too high for this bank: the window misses and nothing is written.
 await expect(page.getByTestId('master251-chord-0')).not.toHaveAttribute('data-hit', /./);
 await stopTurn(page);
 await emit(page, original.chords[0].notes, false);
 expect(await totalAttempts(page, 'octave-down')).toBe(0);
 expect(await totalAttempts(page, 'original')).toBe(0);
});

test('Master range: switching the register during a lap abandons it and leaves both banks alone', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', bpm: 120, routeId: 'single' } });
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await page.getByLabel('Masterの音域').selectOption('octave-down');
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await expect(root(page)).toHaveAttribute('data-range', 'octave-down');
 await emit(page, target.chords[0].notes, false);
 await page.waitForTimeout(600);
 expect(await totalAttempts(page)).toBe(0);
 expect(await totalAttempts(page, 'octave-down')).toBe(0);
 // The lower bank starts empty even though the original one had learned cells.
 expect((await storedCell(page, 'A:0', 'original')).learnedAt).toBe(at);
 expect((await storedCell(page, 'A:0', 'octave-down')).learnedAt).toBeUndefined();
 expect((await storedCell(page, 'A:0', 'octave-down')).attempts).toBe(0);
});

test('Master range: the cells of the two banks stay independent records', async ({page}) => {
 // A passed original cell and an untouched lower cell: the lower map must not inherit the grade.
 await openMaster(page, { master: (master) => { learnAll(master, 'passed'); }, prefs: { guide: 'chord', routeId: 'single', bpm: 100 } });
 await page.getByTestId('master251-tab-test').click();
 await expect(page.getByTestId('master251-matrix-A:0')).toHaveAttribute('data-status', 'passed');
 await page.getByLabel('Masterの音域').selectOption('octave-down');
 await expect(page.getByTestId('master251-matrix-A:0')).toHaveAttribute('data-status', 'new');
 await page.getByLabel('Masterの音域').selectOption('original');
 await expect(page.getByTestId('master251-matrix-A:0')).toHaveAttribute('data-status', 'passed');
});

test('Master range: the home card keeps its number and its height in both ranges', async ({browser}, info) => {
 test.setTimeout(120_000);
 for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  const heights: number[] = [];
  for (const range of ['original', 'octave-down'] as const) {
   const context = await browser.newContext({ viewport: size, baseURL: String(info.project.use.baseURL), locale: 'ja-JP', timezoneId: 'Asia/Tokyo', colorScheme: 'dark' });
   const page = await context.newPage();
   const file = homeFixture('theme');
   const progress = emptyMaster();
   for (const cell of Object.values(progress.cells)) { cell.learnedAt = at; cell.status = 'passed'; }
   for (const id of ['A:0', 'A:5', 'B:3'] as CellKey[]) Object.assign(progress.cells[id], { status: 'master', attempts: 2, successes: 2 });
   file.master251 = { ...progress, selectedRange: range, octaveDown: structuredClone(progress) };
   try {
    await page.addInitScript(({ file, key }) => localStorage.setItem(key, JSON.stringify(file)), { file, key: 'loop-vault:chord-dojo-txt-jazz-v1:data' });
    await expect.poll(async () => {
     try { await page.goto('/?p12=no-midi&p104=theme'); return page.url().includes('p12='); } catch { console.log('GOTO-RETRY'); return false; }
    }, { timeout: 30_000, message: 'the preview server is reachable' }).toBe(true);
    await waitForP104Fixture(page);
    await page.locator('[data-nav=chord-dojo]').click();
    await expect(page.getByTestId('home-master')).toBeVisible();
    await page.evaluate(() => Promise.all((document.getElementById('main-content')?.getAnimations() ?? []).map((animation) => animation.finished.catch(() => undefined))));
    const measured = await page.evaluate(() => {
     const card = document.querySelector('[data-testid=home-master]')!;
     const main = document.getElementById('main-content')!;
     return {
      height: Math.round(card.getBoundingClientRect().height),
      horizontal: document.documentElement.scrollWidth - innerWidth,
      mainOverflow: main.scrollHeight - main.clientHeight,
      scrollTop: main.scrollTop,
     };
    });
    expect(measured.horizontal, `${size.width}x${size.height} ${range}: no horizontal overflow`).toBe(0);
    // The home page itself scrolls with its cards; the card must not add to that, and it is never scrolled on entry.
    if (size.height >= 900) expect(measured.mainOverflow, `${size.width}x${size.height} ${range}: home does not overflow`).toBeLessThanOrEqual(80);
    expect(measured.scrollTop).toBe(0);
    heights.push(measured.height);
    // The 48-cell number is the card's own count, not a range-specific one.
    await expect(page.getByTestId('home-master-count')).toContainText('/ 48');
    await expect(page.getByTestId('master251-continue')).toContainText('続きから');
    for (const tab of ['まわす', 'つかむ', 'ためす']) await expect(page.getByTestId('home-master').getByRole('button', { name: tab, exact: true })).toBeVisible();
   } finally { await context.close(); }
  }
  // Both ranges keep one card height: the home card does not grow when the lower bank is selected.
  expect(Math.abs(heights[0]! - heights[1]!), `${size.width}x${size.height} card height in both ranges`).toBeLessThanOrEqual(1);
 }
});

test('Master range: the direct home links open their tab on the Form 続きから remembers', async ({page}) => {
 // The card's links carry the remembered Form; the tab is the link's own.
 await seedRecentMaster(page, { tab: 'turn', form: 'C', range: 'original', routeId: 'fourth' });
 await openMaster(page, { homeOnly: true });
 await expect(page.getByTestId('master251-continue')).toContainText('続きから: まわす · Form C · 4度1周');
 await page.getByTestId('home-master').getByRole('button', { name: 'まわす', exact: true }).click();
 await expect(root(page)).toHaveAttribute('data-tab', 'turn');
 await expect(root(page)).toHaveAttribute('data-form', 'C');
 for (const tab of ['grab', 'test'] as const) {
  await page.getByTestId('dojo-back').click();
  await expect(page.getByTestId('home-master')).toBeVisible();
  await page.getByTestId('home-master').getByRole('button', { name: tab === 'grab' ? 'つかむ' : 'ためす', exact: true }).click();
  await expect(root(page)).toHaveAttribute('data-tab', tab);
  await expect(root(page)).toHaveAttribute('data-form', 'C');
 }
});

test('Master register: an old v3.3.0 session opens on its own cell as a one-key route', async ({page}) => {
 const file = masterFile((master) => {
  for (const cell of Object.values(master.cells)) { cell.learnedAt = at; cell.status = 'learning'; }
  master.session = { cell: 'D:5', seed: 123, paused: false, mode: 'recall' };
 });
 await openMaster(page, { file });
 await expect(root(page)).toHaveAttribute('data-cell', 'D:5');
 await expect(root(page)).toHaveAttribute('data-form', 'D');
 await expect(page.locator('.p29-route-trigger')).toContainText('1キー反復');
 await expect(page.locator('.p29-key-big')).toHaveText('Key F');
 expect(masterKeyLabel(KEY_NAMES[5])).toBe('F');
});
