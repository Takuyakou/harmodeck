import AxeBuilder from '@axe-core/playwright';
import {test,expect} from '@playwright/test';
import {DEFAULT_MASTER251_PREFS} from '../src/domain/master251/loopPrefs';
import {targetForMasterRange} from '../src/domain/master251/register';
import type {CellKey} from '../src/domain/master251/model';
import {
 emit,learnAll,openMaster,pressChord,storedCell,storedPrefs,root,attemptsByCell,totalAttempts,startTurn,stopTurn,
 expectNoAnswer,playLap,waitDegree,watchStatus,statusLog,
} from './helpers/master251Loop';

/**
 * P29-01: the 2-5-1 Master is three tabs (まわす / つかむ / ためす) and one eight-beat loop per key
 * (ii 2 · V 2 · I 4). These are the loop's own contracts: the guide masks, one record per lap, the recording
 * table of §1-2, the route menu's keyboard rules and the settings that survive a reload.
 */

const chordsOf = (cell: CellKey) => targetForMasterRange(cell, 'original').chords;

async function landmark(page: import('@playwright/test').Page) {
  return page.evaluate(() => ({
    markers: document.querySelectorAll('[data-answer-marker]').length,
    fingers: document.querySelectorAll('[data-finger-label]').length,
    score: document.querySelectorAll('[data-score-midi]').length,
  }));
}

test('251 the guide keeps its promise: 鍵盤あり shows the answer and コード名のみ / キー名のみ never do', async ({page}) => {
 const cell: CellKey = 'A:0', chords = chordsOf(cell);
 await openMaster(page, { prefs: { guide: 'keys', staffVisible: true } });
 await expect(root(page)).toHaveAttribute('data-guide', 'keys');
 // 鍵盤あり: the keyboard, the fingers, the note names and the staff are the answer, on purpose.
 await expect(page.locator('[data-answer-marker]').first()).toBeVisible();
 await expect(page.locator('[data-finger-label]').first()).toBeVisible();
 await expect(page.getByTestId('master251-staff')).toBeVisible();
 await expect(page.locator('[data-score-midi]').first()).toBeAttached();

 // コード名のみ: the chord names stay, the keyboard / staff / fingering must not be answers.
 await page.getByTestId('master251-guide-chord').click();
 await expect(root(page)).toHaveAttribute('data-guide', 'chord');
 await expectNoAnswer(page);
 expect((await landmark(page)).markers + (await landmark(page)).fingers + (await landmark(page)).score).toBe(0);
 await expect(page.locator('.p29-chord b')).toHaveText(chords.map((chord) => chord.symbol));
 // The staff toggle stays on, but there is no answer to draw for コード名のみ.
 await page.getByTestId('master251-staffVisible').click();
 await expectNoAnswer(page);

 // キー名のみ: the chord names go too — the cards and the next-key preview show no symbol.
 await page.getByTestId('master251-guide-key').click();
 await expect(root(page)).toHaveAttribute('data-guide', 'key');
 await expectNoAnswer(page);
 await expect(page.locator('.p29-chord b')).toHaveText(['？', '？', '？']);
 for (const chord of chords) {
   expect(await root(page).innerText()).not.toContain(chord.symbol);
   expect(await root(page).innerHTML()).not.toContain(chord.symbol);
 }
 await expect(page.locator('.p29-next-row span')).toHaveText('？ → ？ → ？');
 // The key itself is the question, so it stays.
 await expect(page.locator('.p29-key-big')).toHaveText('Key C');
});

test('251 one lap played inside the windows records exactly once and marks the three cards', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 100 } });
 const before = (await storedCell(page, 'A:0')).attempts;
 await startTurn(page);
 const played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(before + 1);
 const cell = await storedCell(page, 'A:0');
 expect(cell.attempts).toBe(1);
 expect(cell.successes).toBe(1);
 expect(cell.recent).toHaveLength(1);
 expect(cell.recent[0]).toMatchObject({ ok: true, usedHint: false, bpm: 80 });
 expect(cell.recent[0]!.recallSec).toBeGreaterThanOrEqual(0);
 expect(cell.status).toBe('passed');
 expect(cell.learnedAt).toBeTruthy();
 // The loop keeps going: the next lap does not repeat the record on its own.
 await page.waitForTimeout(400);
 expect((await storedCell(page, 'A:0')).attempts).toBe(1);
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
 expect(await totalAttempts(page)).toBe(1);
});

test('251 a silent lap never writes: no keys and an interrupted lap leave all 48 attempts alone', async ({page}) => {
 await openMaster(page, { prefs: { bpm: 100, routeId: 'fourth' } });
 const before = await attemptsByCell(page);
 const total = await totalAttempts(page);
 await startTurn(page);
 // The loop rolls through a whole key: the display moves to the route's next key.
 await expect(root(page)).toHaveAttribute('data-cell', 'A:5', { timeout: 20_000 });
 expect(await attemptsByCell(page)).toEqual(before);
 // A second lap that is interrupted before its eight beats finish writes nothing either.
 const partial = (await root(page).getAttribute('data-cell')) as CellKey;
 const partialTarget = targetForMasterRange(partial, 'original');
 await waitDegree(page, 0, 20_000);
 await emit(page, partialTarget.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await stopTurn(page);
 await emit(page, partialTarget.chords[0].notes, false);
 expect(await totalAttempts(page)).toBe(total);
 expect(await attemptsByCell(page)).toEqual(before);
});

test('251 a 鍵盤あり lap that misses a chord is practice only: it writes nothing', async ({page}) => {
 await openMaster(page, { prefs: { guide: 'keys', bpm: 100, routeId: 'single' } });
 const before = (await storedCell(page, 'A:0')).attempts;
 await startTurn(page);
 // ii is played, V and I are left to go by.
 const target = targetForMasterRange('A:0', 'original');
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await expect(root(page)).toHaveAttribute('data-cell', 'A:0');
 // ① with an incomplete answer is practice only; never claim a saved partial record.
 await expect(page.getByTestId('master251-status')).toHaveAttribute('data-lap-save', 'skipped', { timeout: 20_000 });
 await expect(page.getByTestId('master251-status')).toContainText('一部のコードが揃いました（記録しません）');
 expect((await storedCell(page, 'A:0')).attempts).toBe(before);
 await stopTurn(page);
 await emit(page, target.chords[0].notes, false);
 expect((await storedCell(page, 'A:0')).attempts).toBe(before);
});

test('251 leaving the screen mid-lap interrupts it: nothing is recorded', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', bpm: 120, routeId: 'single' } });
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await page.getByTestId('dojo-back').click();
 await expect(page.getByTestId('master251')).toHaveCount(0);
 await emit(page, target.chords[0].notes, false);
 // The interrupted lap must never arrive at the record, even after its eight beats would have passed.
 await page.waitForTimeout(2_000);
 expect(await totalAttempts(page)).toBe(0);
});

test('251 a lost MIDI connection interrupts the lap instead of recording a failure', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', bpm: 120, routeId: 'single' } });
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await page.evaluate(async () => { await (window as typeof window & { __p12Midi: { unplug: () => Promise<void> } }).__p12Midi.unplug(); });
 await expect(page.getByTestId('master251')).toHaveAttribute('data-phase', 'idle');
 await expect(page.getByTestId('midi-required-notice')).toContainText('MIDI が外れました');
 await page.waitForTimeout(2_000);
 // §1-2: a lap cut by a lost connection is not handed to `recordAttempt`, not even as a failure.
 expect(await totalAttempts(page)).toBe(0);
});

test('251 a wrong register inside a window keeps the loop playing and still writes nothing', async ({page}) => { await openMaster(page, { prefs: { guide: 'chord', bpm: 100, routeId: 'single' } });
 const before = (await storedCell(page, 'A:0')).attempts;
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await watchStatus(page);
 await waitDegree(page, 0);
 // The right pitch classes one octave up: the loop says 音域 and never stops the accompaniment.
 await emit(page, target.chords[0].notes.map((note) => note + 12));
 await expect.poll(async () => (await statusLog(page)).some((text) => text.includes('音域')), { timeout: 5_000 }).toBe(true);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await emit(page, target.chords[0].notes.map((note) => note + 12), false);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 expect((await storedCell(page, 'A:0')).attempts).toBe(before);
 await stopTurn(page);
});

test('251 the route menu closes on Esc and hands the focus back to its trigger', async ({page}) => {
 await openMaster(page);
 const trigger = page.getByTestId('master251-route-trigger');
 await expect(trigger).toContainText('4度1周');
 await trigger.click();
 await expect(page.getByTestId('master251-route-menu')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('master251-route-menu')).toHaveCount(0);
 await expect(trigger).toBeFocused();
 // The focus rule holds for outside clicks too, and the choice is written to the settings.
 await trigger.click();
 await page.getByTestId('master251-route-down').click();
 await expect(trigger).toContainText('全音下降');
 await expect(page.getByTestId('master251-route-menu')).toHaveCount(0);
 expect((await storedPrefs(page)).routeId).toBe('down');
});

test('251 switching to 鍵盤あり during a lap marks that lap as a hint and blocks a clean pass', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', bpm: 100, routeId: 'single' } });
 const before = (await storedCell(page, 'A:0')).attempts;
 const learnedBefore = (await storedCell(page, 'A:0')).learnedAt;
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 // Showing the answer mid-lap turns this lap into a practice lap.
 await page.getByTestId('master251-guide-keys').click();
 await expect(page.locator('[data-answer-marker]').first()).toBeVisible();
 await waitDegree(page, 1);
 await pressChord(page, target.chords[1].notes, target.chords[0].notes);
 await waitDegree(page, 2);
 await pressChord(page, target.chords[2].notes, target.chords[1].notes);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts, { timeout: 20_000 }).toBe(before + 1);
 const cell = await storedCell(page, 'A:0');
 expect(cell.recent.at(-1)).toMatchObject({ ok: true, usedHint: true });
 // A hinted success is practice: the cell stays learning and is not re-promoted.
 expect(cell.status).toBe('learning');
 expect(cell.learnedAt).toBe(learnedBefore);
 await stopTurn(page);
 await emit(page, target.chords[2].notes, false);
});

test('251 the turn settings (tab, Form, range, route, BPM, guide, staff) survive a reload', async ({page}) => {
 await openMaster(page);
 await page.locator('.p29-route-trigger').click();
 await page.getByTestId('master251-route-white').click();
 await expect(page.locator('.p29-route-trigger')).toContainText('白鍵中心');
 // The BPM is the shared scrub field now: type the number and confirm it.
 await page.getByTestId('master251-bpm-value').dblclick();
 await page.getByTestId('master251-bpm-input').fill('120');
 await page.getByTestId('master251-bpm-input').press('Enter');
 await expect(page.getByTestId('master251-bpm-value')).toHaveAttribute('aria-valuenow','120');
 await page.getByTestId('master251-guide-key').click();
 await page.getByTestId('master251-staffVisible').click();
 // Form and range are the header's own settings, so they are changed from another tab.
 await page.getByTestId('master251-tab-grab').click();
 await page.getByTestId('master251-form-C').click();
 await page.getByLabel('Masterの音域').selectOption('octave-down');
 await expect(root(page)).toHaveAttribute('data-range', 'octave-down');
 const saved = await storedPrefs(page);
 expect(saved).toMatchObject({ tab: 'grab', form: 'C', range: 'octave-down', routeId: 'white', bpm: 120, guide: 'key', staffVisible: true });

 await page.reload();
 await page.locator('[data-nav="chord-dojo"]').click();
 await page.evaluate(async () => { await (window as typeof window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect(); });
 await page.getByRole('button', { name: '2-5-1 Master' }).click();
 const after = root(page);
 await expect(after).toHaveAttribute('data-tab', 'grab');
 await expect(after).toHaveAttribute('data-form', 'C');
 await expect(after).toHaveAttribute('data-range', 'octave-down');
 await expect(after).toHaveAttribute('data-guide', 'key');
 // Back on まわす the route, the BPM, the guide and the staff toggle are the ones that were set.
 await page.getByTestId('master251-tab-turn').click();
 await expect(page.locator('.p29-route-trigger')).toContainText('白鍵中心');
 await expect(page.getByTestId('master251-bpm-value')).toHaveAttribute('aria-valuenow','120');
 await expect(page.getByTestId('master251-guide-key')).toHaveAttribute('data-on');
 await expect(page.getByTestId('master251-staffVisible')).toHaveAttribute('data-on');
 expect(DEFAULT_MASTER251_PREFS.routeId).toBe('fourth');
});

test('251 accessibility: no serious or critical violations on the loop screen', async ({page}) => {
 await openMaster(page, { prefs: { routeId: 'fourth' } });
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 const result = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] }).include('.master251').analyze();
 expect(result.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')).toEqual([]);
 await stopTurn(page);
});

test('251 the practice BPM popover does not steal the field or stop a loop at a BPM bound', async ({ page }) => {
 await openMaster(page, { prefs: { routeId: 'single', bpm: 140 } });
 const field = page.getByTestId('master251-bpm-value'), panel = page.getByTestId('master251-bpm-popover');
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await field.click();
 await expect(panel).toBeVisible();
 const fieldBox = (await field.boundingBox())!, panelBox = (await panel.boundingBox())!;
 expect(Math.abs(panelBox.x - fieldBox.x)).toBeLessThan(2);
 await field.hover();
 await page.mouse.wheel(0, -80);
 await expect(field).toHaveAttribute('aria-valuenow', '140');
 await expect(panel).toBeVisible();
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await field.press('Tab');
 await expect(panel.getByRole('button', { name: '40', exact: true })).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(panel).toHaveCount(0);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await field.click();
 await field.dblclick();
 await page.getByTestId('master251-bpm-input').fill('100');
 await page.getByTestId('master251-bpm-input').press('Enter');
 await expect(field).toHaveAttribute('aria-valuenow', '100');
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await stopTurn(page);
});

test('R6 Master BPM 80 has one intact horizontal field at 768×640', async ({ page }) => {
 await page.setViewportSize({width:768,height:640});
 await openMaster(page, { prefs: { routeId:'single', bpm:80 } });
 const field=page.getByTestId('master251-bpm-value');
 await expect(field).toHaveAttribute('aria-valuenow','80');
 const placement=await field.evaluate(element=>{
  const bounds=(candidate: Element|null)=>candidate?.getBoundingClientRect()?.toJSON();
  return {field:bounds(element), label:bounds(element.querySelector('.lv-global-bpm-label')),
   number:bounds(element.querySelector('.lv-global-bpm-number')),
   down:bounds(element.parentElement!.querySelector('[data-testid=master251-bpm-down]')),
   up:bounds(element.parentElement!.querySelector('[data-testid=master251-bpm-up]')),
   viewport:document.documentElement.clientWidth, scroll:document.documentElement.scrollWidth};
 });
 expect(placement.number.right).toBeLessThanOrEqual(placement.label.left);
 expect(placement.down.right).toBeLessThanOrEqual(placement.field.left);
 expect(placement.field.right).toBeLessThanOrEqual(placement.up.left);
 for(const button of [placement.down,placement.up]){
  expect(Math.abs((button.top+button.bottom-placement.field.top-placement.field.bottom)/2)).toBeLessThan(2);
 }
 for(const key of ['label','number'] as const){
  const item=placement[key];
  expect(item.top).toBeGreaterThanOrEqual(placement.field.top);
  expect(item.bottom).toBeLessThanOrEqual(placement.field.bottom);
  expect(Math.abs((item.top+item.bottom-placement.field.top-placement.field.bottom)/2)).toBeLessThan(2);
 }
 expect(placement.scroll).toBe(placement.viewport);
 const menu=page.getByTestId('master251-bpm-popover');
 await field.press('Enter');
 await expect(menu).toBeVisible();
 const box=(await menu.boundingBox())!;
 expect(box.x).toBeGreaterThanOrEqual(0);
 expect(box.x+box.width).toBeLessThanOrEqual(768);
 expect(box.y).toBeGreaterThanOrEqual(0);
 expect(box.y+box.height).toBeLessThanOrEqual(640);
 await field.press('ArrowUp');
 await expect(field).toHaveAttribute('aria-valuenow','81');
 await field.press('Escape');
 await expect(menu).toHaveCount(0);
 await expect(field).toBeFocused();
});
