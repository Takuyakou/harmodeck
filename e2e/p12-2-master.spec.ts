import {test,expect,type Page} from '@playwright/test';
import {targetForMasterRange} from '../src/domain/master251/register';
import {
 emit,expectNoAnswer,focusBody,learnAll,openMaster,playLap,root,startTurn,statusLog,stopTurn,
 storedCell,totalAttempts,waitDegree,watchStatus,
} from './helpers/master251Loop';

/**
 * P12.2's recording discipline, moved onto the P29 loop. The old screen judged one cell per attempt with pause,
 * Ready and a two-beat rest; the loop judges one key per eight beats, so the same contracts read differently:
 * one lap is one record, an interrupted lap is none, and the BPM handed to `recordAttempt` is the quantized one.
 */

/** Counts the sample voices the input piano starts, so "played while stopped" can be proved from the audio side. */
async function probeAudio(page: Page) {
 await page.addInitScript(() => {
  const probe = { starts: 0 };
  (window as unknown as { __p122AudioStarts: typeof probe }).__p122AudioStarts = probe;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
   if (this.buffer && this.buffer.duration > 0.1) probe.starts += 1;
   return start.apply(this, args);
  };
 });
}
const starts = (page: Page) => page.evaluate(() => (window as unknown as { __p122AudioStarts: { starts: number } }).__p122AudioStarts.starts);

test('P12.2 1 a completed lap records once and stopping never repeats the previous record', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 120 } });
 await startTurn(page);
 const played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(1);
 const first = await storedCell(page, 'A:0');
 expect(first.successes).toBe(1);
 // Stopping right after the lap and starting again does not write the recorded lap a second time.
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
 await page.waitForTimeout(500);
 expect((await storedCell(page, 'A:0')).attempts).toBe(1);
 await startTurn(page);
 await page.waitForTimeout(400);
 await stopTurn(page);
 expect((await storedCell(page, 'A:0')).attempts).toBe(1);
 expect((await storedCell(page, 'A:0')).recent).toHaveLength(1);
});

test('P12.2 2 a new cell becomes learning on its first lap and passes on the second', async ({page}) => {
 // §1-2: `modeFor` hands a new cell "learn", and a learn record always carries the hint flag — so the first lap
 // can only move it to learning; the second lap is the one that can pass it.
 await openMaster(page, { prefs: { guide: 'chord', routeId: 'single', bpm: 120 } });
 await startTurn(page);
 let played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(1);
 let cell = await storedCell(page, 'A:0');
 expect(cell.status).toBe('learning');
 expect(cell.learnedAt).toBeUndefined();
 expect(cell.recent.at(-1)).toMatchObject({ ok: true, usedHint: true });
 // The loop repeats the single key: the next lap is the unassisted one.
 await emit(page, played.notes[2]!, false);
 played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(2);
 cell = await storedCell(page, 'A:0');
 expect(cell.recent.at(-1)).toMatchObject({ ok: true, usedHint: false });
 expect(cell.status).toBe('passed');
 expect(cell.learnedAt).toBeTruthy();
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
});

test('P12.2 1 a wrong chord is recorded as a failure, never as a success', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 120 } });
 const before = await totalAttempts(page);
 const target = targetForMasterRange('A:0', 'original');
 const wrongV = target.chords[1].notes.map((note, index) => index === 0 ? note + 1 : note);
 await startTurn(page);
 await watchStatus(page);
 // ii lands, V is played a semitone away from the answer, I lands again.
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 await waitDegree(page, 1);
 await emit(page, target.chords[0].notes.filter((note) => !wrongV.includes(note)), false);
 await emit(page, wrongV.filter((note) => !target.chords[0].notes.includes(note)));
 await expect(page.getByTestId('master251-chord-1')).not.toHaveAttribute('data-hit', /./);
 await waitDegree(page, 2);
 await emit(page, wrongV.filter((note) => !target.chords[2].notes.includes(note)), false);
 await emit(page, target.chords[2].notes.filter((note) => !wrongV.includes(note)));
 await expect(page.getByTestId('master251-chord-2')).toHaveAttribute('data-hit', 'true');
 // §1-2: two of the three chords land, so this lap is handed to `recordAttempt` as a failure — a miss and not
 // a success, and the cell keeps its successes.
 await page.waitForTimeout(2_500);
 expect(await totalAttempts(page)).toBe(before + 1);
 const cell = await storedCell(page, 'A:0');
 expect(cell.recent.at(-1)).toMatchObject({ ok: false });
 expect(cell.successes).toBe(0);
 expect((await statusLog(page)).some((text) => /余分な音|足りない音|音域|そろいませんでした/.test(text))).toBe(true);
 await stopTurn(page);
});

test('P12.2 2 the loop stops on Escape, then leaves the screen on a second Escape', async ({page}) => {
 await openMaster(page, { prefs: { bpm: 120, routeId: 'fourth' } });
 await startTurn(page);
 await focusBody(page);
 await page.keyboard.press('Escape');
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await expect(root(page)).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('master251')).toHaveCount(0);
 await expect(page.getByTestId('home-master')).toBeVisible();
});

test('P12.2 12 an open MIDI dialog closes before Escape reaches the screen', async ({page}) => {
 await openMaster(page, { prefs: { bpm: 120 } });
 await startTurn(page);
 // Opening the MIDI panel is a settings move: it stops the loop first, by design.
 await page.getByTestId('master251-midi').click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await focusBody(page);
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('midi-panel')).toHaveCount(0);
 // The dialog took the first Escape; the screen is still open.
 await expect(root(page)).toBeVisible();
 await focusBody(page);
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('master251')).toHaveCount(0);
});

test('P12.2 4 MIDI input is audible while the loop is stopped and writes no record', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { prefs: { bpm: 120 } });
 await expect(root(page)).toHaveAttribute('data-audio', 'ready');
 const before = await starts(page);
 await emit(page, [36]);
 await expect.poll(() => starts(page)).toBeGreaterThan(before);
 await page.waitForTimeout(1_500);
 expect((await storedCell(page, 'A:0')).attempts).toBe(0);
 await emit(page, [36], false);
});

test('P12.2 9 the record keeps the quantized BPM: 80 and above count as 80, below lands on its step', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 100 } });
 // The chip names the step the record will carry.
 await expect(page.locator('.p29-bpm em')).toHaveText('80+ MASTER対象');
 await startTurn(page);
 let played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(1);
 expect((await storedCell(page, 'A:0')).recent.at(-1)).toMatchObject({ bpm: 80 });
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
 // 60 BPM keeps the 60 step in the record but the loop is still driven by the field's own tempo.
 await page.getByTestId('master251-bpm-value').dblclick();
 await page.getByTestId('master251-bpm-input').fill('60');
 await page.getByTestId('master251-bpm-input').press('Enter');
 await expect(page.getByTestId('master251-bpm-value')).toHaveAttribute('aria-valuenow','60');
 await expect(page.locator('.p29-bpm em')).toHaveText('記録:60');
 await startTurn(page);
 played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(2);
 expect((await storedCell(page, 'A:0')).recent.at(-1)).toMatchObject({ bpm: 60 });
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
});

test('P12.2 9 a clean 80 BPM lap on another day turns a qualified cell into MASTER', async ({page}) => {
 await openMaster(page, {
  master: (master) => {
   learnAll(master, 'learning');
   Object.assign(master.cells['A:0'], { status: 'passed', currentBpm: 80, qualifiedAt: '2026-10-01T00:00:00.000Z' });
  },
  prefs: { guide: 'chord', routeId: 'single', bpm: 100 },
 });
 await expect(root(page)).toHaveAttribute('data-guide', 'chord');
 await startTurn(page);
 const played = await playLap(page);
 await expect.poll(async () => (await storedCell(page, 'A:0')).attempts).toBe(1);
 const cell = await storedCell(page, 'A:0');
 expect(cell.status).toBe('master');
 expect(cell.qualifiedAt).toBeTruthy();
 expect(cell.recent.at(-1)).toMatchObject({ ok: true, usedHint: false, bpm: 80 });
 await stopTurn(page);
 await emit(page, played.notes[2]!, false);
});

test('P12.2 8 the flat key names use the musical glyph in the labels and their accessible names', async ({page}) => {
 await openMaster(page);
 const strip = page.getByTestId('master251-keys12');
 await expect(strip).toContainText('E♭');
 await expect(strip).toContainText('A♭');
 await expect(strip).toContainText('B♭');
 const labels = await page.getByTestId('master251-key12').evaluateAll((list) => list.map((item) => item.getAttribute('aria-label')));
 expect(labels[3]).toContain('E♭');
 expect(labels[8]).toContain('A♭');
 expect(labels[10]).toContain('B♭');
 expect(await root(page).innerText()).not.toMatch(/\b[A-G]b(\d|\b)/);
 // The key the loop is on uses the same spelling.
 await page.getByTestId('master251-form-A').click();
 await page.locator('.p29-key-big').filter({ hasText: 'Key' }).first().waitFor();
 expect(await page.locator('.p29-key-big').first().innerText()).toMatch(/^Key [A-G][♭#]?$/);
});

for (const change of ['route', 'range', 'form'] as const) test(`P12.2 5 ${change} during a lap abandons it without a record`, async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', bpm: 120, routeId: 'single' } });
 const before = await totalAttempts(page);
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await waitDegree(page, 0);
 await emit(page, target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit', 'true');
 if (change === 'route') { await page.locator('.p29-route-trigger').click(); await page.getByTestId('master251-route-down').click(); }
 if (change === 'range') await page.getByLabel('Masterの音域').selectOption('octave-down');
 if (change === 'form') await page.getByTestId('master251-form-B').click();
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await emit(page, target.chords[0].notes, false);
 await page.waitForTimeout(600);
 expect(await totalAttempts(page), `${change} leaves the 原音域 records alone`).toBe(before);
 expect(await totalAttempts(page, 'octave-down'), `${change} leaves the lower records alone`).toBe(0);
});

test('P12.2 7 showing the answer mid-lap keeps the answer off the next lap', async ({page}) => {
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 120 } });
 const target = targetForMasterRange('A:0', 'original');
 await startTurn(page);
 await expectNoAnswer(page);
 // The staff and the keyboard appear only for 鍵盤あり; switching back removes them and the settings stay clean.
 await page.getByTestId('master251-guide-keys').click();
 await expect(page.locator('[data-answer-marker]').first()).toBeVisible();
 await page.getByTestId('master251-guide-chord').click();
 await expectNoAnswer(page);
 expect((await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).guide, 'loop-vault:master251-prefs:v1'))).toBe('chord');
 await stopTurn(page);
 await emit(page, target.chords[0].notes, false);
});

test('P12.2 3 the tab order never carries a stopped audition into the loop', async ({page}) => {
 await openMaster(page, { prefs: { guide: 'chord' } });
 await page.getByTestId('master251-chord-0').click();
 await expect(root(page)).toHaveAttribute('data-phase', 'idle');
 await page.getByTestId('master251-tab-grab').click();
 await page.getByTestId('master251-tab-turn').click();
 await expect(page.getByTestId('master251-play')).toContainText('ループ開始');
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await stopTurn(page);
});
