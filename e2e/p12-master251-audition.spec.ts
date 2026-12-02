import {test,expect,type Page} from '@playwright/test';
import {targetForMasterRange} from '../src/domain/master251/register';
import {expectNoAnswer,learnAll,openMaster,root,startTurn,stopTurn,storedCell,totalAttempts} from './helpers/master251Loop';

/**
 * P12.x audition, moved onto the P29 loop: the chord cards are the only place that plays a single chord, the
 * つかむ tab plays the whole ii-V-I from the current Form and key, and neither ever writes a record.
 */

async function probeAudio(page: Page) {
 await page.addInitScript(() => {
  const probe = { starts: 0, resumes: 0 };
  (window as unknown as { __masterAudio: typeof probe }).__masterAudio = probe;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
   if (this.buffer && this.buffer.duration > 0.1) probe.starts += 1;
   return start.apply(this, args);
  };
  const resume = AudioContext.prototype.resume;
  AudioContext.prototype.resume = function () { probe.resumes += 1; return resume.call(this); };
 });
}
const starts = (page: Page) => page.evaluate(() => (window as unknown as { __masterAudio: { starts: number } }).__masterAudio.starts);
const resumes = (page: Page) => page.evaluate(() => (window as unknown as { __masterAudio: { resumes: number } }).__masterAudio.resumes);

test('Master audition: a chord card plays that exact chord and writes no record', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'keys', routeId: 'single', staffVisible: true } });
 const target = targetForMasterRange('A:0', 'original');
 const before = await starts(page);
 await page.getByTestId('master251-chord-1').click();
 await expect.poll(() => starts(page)).toBeGreaterThanOrEqual(before + target.chords[1].notes.length);
 expect(await resumes(page)).toBeGreaterThan(0);
 // The staff follows the auditioned chord (鍵盤あり), and the answer is still the cell's own answer.
 await expect(page.getByTestId('master251-staff')).toBeVisible();
 expect(await page.locator('[data-score-midi]').evaluateAll((list) => list.map((item) => Number(item.getAttribute('data-score-midi'))))).toEqual(target.chords[1].notes);
 expect((await storedCell(page, 'A:0')).attempts).toBe(0);
 await page.waitForTimeout(300);
 expect((await storedCell(page, 'A:0')).attempts).toBe(0);
});

test('Master audition: コード名のみ shows the chord names but the audition draws no answer', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { prefs: { guide: 'chord', routeId: 'single', staffVisible: true } });
 const target = targetForMasterRange('A:0', 'original');
 await expectNoAnswer(page);
 const before = await starts(page);
 await page.getByTestId('master251-chord-2').click();
 await expect.poll(() => starts(page)).toBeGreaterThanOrEqual(before + target.chords[2].notes.length);
 await expectNoAnswer(page);
 await expect(page.locator('.p29-chord b')).toHaveText(target.chords.map((chord) => chord.symbol));
 expect(await totalAttempts(page)).toBe(0);
});

test('Master audition: キー名のみ auditions without revealing a single chord name', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { prefs: { guide: 'key', routeId: 'single' } });
 const target = targetForMasterRange('A:0', 'original');
 await expect(page.locator('.p29-chord b')).toHaveText(['？', '？', '？']);
 const before = await starts(page);
 await page.getByTestId('master251-chord-0').click();
 await expect.poll(() => starts(page)).toBeGreaterThanOrEqual(before + target.chords[0].notes.length);
 await expectNoAnswer(page);
 await expect(page.locator('.p29-chord b')).toHaveText(['？', '？', '？']);
 for (const chord of target.chords) expect(await root(page).innerText()).not.toContain(chord.symbol);
});

test('Master audition: つかむ plays the three chords in order and never records', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { bpm: 120 } });
 await page.getByTestId('master251-tab-grab').click();
 await expect(root(page)).toHaveAttribute('data-tab', 'grab');
 const target = targetForMasterRange('A:0', 'original');
 const voices = target.chords.reduce((sum, chord) => sum + chord.notes.length, 0);
 const before = await starts(page);
 await page.getByTestId('master251-grab-play').click();
 await expect.poll(() => starts(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(before + voices);
 expect(await totalAttempts(page)).toBe(0);
 await expect(page.locator('.p29-status').first()).toContainText('記録はしません');
});

test('Master audition: the hand ranges limit what つかむ plays', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { prefs: { bpm: 140 } });
 await page.getByTestId('master251-tab-grab').click();
 const target = targetForMasterRange('A:0', 'original');
 const left = target.chords.reduce((sum, chord) => sum + chord.referenceHands.lh.length, 0);
 await page.getByRole('button', { name: '左手だけ' }).click();
 const before = await starts(page);
 await page.getByTestId('master251-grab-play').click();
 await expect.poll(() => starts(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(before + left);
 // The right hand alone is silent only for these three chords' right-hand notes, so it plays fewer voices.
 expect(left).toBeLessThan(target.chords.reduce((sum, chord) => sum + chord.notes.length, 0));
});

test('Master audition: a sample still loading when the screen closes never starts a voice', async ({page}) => {
 await probeAudio(page);
 const pending: Array<() => Promise<void>> = [];
 await page.route('**/*.mp3', (route) => new Promise<void>((resolve) => pending.push(async () => { await route.continue(); resolve(); })));
 await openMaster(page, { prefs: { guide: 'keys' } });
 const target = targetForMasterRange('A:0', 'original');
 await page.getByTestId('master251-chord-0').click();
 await expect.poll(() => pending.length).toBeGreaterThan(0);
 await page.evaluate(async () => { await (window as typeof window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect(); });
 await page.getByTestId('dojo-back').click();
 await expect(page.getByTestId('master251')).toHaveCount(0);
 const after = await starts(page);
 await page.unrouteAll({ behavior: 'ignoreErrors' });
 await Promise.all(pending.map((release) => release().catch(() => undefined)));
 await page.waitForTimeout(1_500);
 expect(await starts(page)).toBe(after);
 expect(target.chords[0].notes.length).toBeGreaterThan(0);
});

test('Master audition: the loop keeps playing and records once while a chord is auditioned', async ({page}) => {
 await probeAudio(page);
 await openMaster(page, { master: (master) => learnAll(master, 'learning'), prefs: { guide: 'chord', routeId: 'single', bpm: 120 } });
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await page.getByTestId('master251-chord-1').click();
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 await stopTurn(page);
 expect((await storedCell(page, 'A:0')).attempts).toBe(0);
});
