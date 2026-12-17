import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  attemptsByCell, expectNoAnswer, openMaster, playLap, releaseAll, root, setCell, STORAGE, storedCell, targetForMasterRange,
} from './helpers/master251Loop';

const CELL = 'A:0';
const LEARNED_AT = '2026-10-01T00:00:00.000Z';
const PAST_ATTEMPT = { at: LEARNED_AT, ok: true, usedHint: false, recallSec: 0.4 };
const testState = 'data-test-state';
const matrixCell = (page: Page) => root(page).getByTestId('master251-matrix-' + CELL);
const startButton = (page: Page) => root(page).getByTestId('master251-test-start');
const rules = (page: Page) => root(page).getByTestId('master251-test-rules');
const beats = (page: Page) => root(page).getByTestId('master251-test-beats');
const cancelButton = (page: Page) => root(page).getByTestId('master251-test-cancel');
const testGuide = (page: Page) => root(page).getByRole('group', { name: 'テストのガイド' });

interface Probe {
  audioStarts: number;
  recordWrites: number;
  activations: boolean[];
  duplicateRequests: number;
}

async function openPaperTest(page: Page, size: { width: number; height: number }, learned = false) {
  await page.setViewportSize(size);
  await page.addInitScript(recordKey => {
    localStorage.setItem('loop-vault:app-skin:v1', 'paper');
    const probe: Probe = { audioStarts: 0, recordWrites: 0, activations: [], duplicateRequests: 0 };
    Object.assign(window, { __masterPreStartProbe: probe });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === recordKey) probe.recordWrites += 1;
      return setItem.call(this, key, value);
    };
    // Observe native scheduling without replacing the Tone clock, sampler, or metronome.
    const startBuffer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof startBuffer>) {
      probe.audioStarts += 1;
      return startBuffer.apply(this, args);
    };
    const startOscillator = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args: Parameters<typeof startOscillator>) {
      probe.audioStarts += 1;
      return startOscillator.apply(this, args);
    };
  }, STORAGE);
  await openMaster(page, {
    link: 'test',
    prefs: { bpm: 100, routeId: 'single', guide: learned ? 'chord' : 'keys', clickOn: true, bassOn: true },
    // A genuinely learned cell allows the existing policy to record an independent attempt.
    master: learned ? master => setCell(master, CELL, {
      status: 'passed', learnedAt: LEARNED_AT, attempts: 1, successes: 1, lastAt: LEARNED_AT,
      lastSuccessAt: LEARNED_AT, bestRecallSec: PAST_ATTEMPT.recallSec, recent: [PAST_ATTEMPT],
    }) : undefined,
  });
  await expect(page.locator('html')).toHaveAttribute('data-app-skin', 'paper');
  await expect(root(page)).toHaveAttribute('data-connected', 'true');
  await expect(root(page)).toHaveAttribute('data-tab', 'test');
  await expect(root(page).locator('.p29-cell')).toHaveCount(48);
}

function evidence(page: Page) {
  return page.evaluate(key => {
    const { audioStarts, recordWrites } = (window as typeof window & { __masterPreStartProbe: Probe }).__masterPreStartProbe;
    return { audioStarts, recordWrites, record: localStorage.getItem(key) };
  }, STORAGE);
}

async function expectReady(page: Page) {
  await expect(root(page)).toHaveAttribute('data-phase', 'test');
  await expect(root(page)).toHaveAttribute(testState, 'ready');
  await expect(root(page)).toHaveAttribute('data-cell', CELL);
  await expect(root(page).getByTestId('master251-test-title')).toContainText(/Side A.*Key C/);
  await expect(startButton(page)).toHaveAccessibleName('1周だけ');
  await expect(startButton(page)).toBeEnabled();
  await expect(startButton(page)).toBeFocused();
  await expect(rules(page)).toBeVisible();
  await expect(beats(page).locator('.p29-beat')).toHaveCount(8);
  await expect(beats(page).locator('[data-current]')).toHaveCount(0);
  await expect(root(page).locator('.p29-chord[data-hit]')).toHaveCount(0);
  await expect(page.getByTestId('master251-test-result')).toHaveCount(0);
}

async function bounds(locator: Locator) {
  return locator.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const clips = (value: string) => /^(auto|scroll|hidden|clip)$/.test(value);
    let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
    for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor), box = ancestor.getBoundingClientRect();
      const x = box.left + ancestor.clientLeft, y = box.top + ancestor.clientTop;
      if (clips(style.overflowX)) {
        left = Math.max(left, x);
        right = Math.min(right, x + ancestor.clientWidth);
      }
      if (clips(style.overflowY)) {
        top = Math.max(top, y);
        bottom = Math.min(bottom, y + ancestor.clientHeight);
      }
    }
    const cx = (rect.left + rect.right) / 2, cy = (rect.top + rect.bottom) / 2;
    const center = document.elementFromPoint(cx, cy);
    return {
      height: rect.height,
      clip: Math.max(0, left - rect.left, top - rect.top, rect.right - right, rect.bottom - bottom),
      hitsCenter: center !== null && el.contains(center),
    };
  });
}

for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 Paper Master ready view is idle, fits naturally, and Escape restores the matrix at ${size.width}×${size.height}`, async ({ page }, info) => {
    await openPaperTest(page, size);
    const before = await evidence(page);

    await matrixCell(page).click();
    await expectReady(page);
    expect(await startButton(page).evaluate(el => el.tagName)).toBe('BUTTON');
    const keys = root(page).getByTestId('master251-test-keyboard').locator('svg').first();
    for (const [name, item] of [
      ['Start', startButton(page)], ['Cancel', cancelButton(page)], ['rules', rules(page)],
      ['guide', testGuide(page)], ['beat strip', beats(page)], ['keyboard', keys],
    ] as const) {
      await expect(item, name).toBeVisible();
      await expect.poll(async () => (await bounds(item)).clip, { message: name + ' is not clipped' }).toBeLessThanOrEqual(1);
    }
    for (const item of [startButton(page), cancelButton(page)]) {
      expect((await bounds(item)).hitsCenter, 'action is reachable without scrolling').toBe(true);
    }
    expect((await bounds(keys)).height, 'the key bed is not shrunk to make room').toBeGreaterThanOrEqual(size.width === 1440 ? 175 : 128);
    const pageScroll = await page.locator('#main-content').evaluate(el => ({
      top: el.scrollTop, left: el.scrollLeft,
      x: Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth),
      y: Math.max(el.scrollHeight - el.clientHeight, document.documentElement.scrollHeight - innerHeight),
    }));
    expect(pageScroll.top).toBe(0);
    expect(pageScroll.left).toBe(0);
    expect(pageScroll.x).toBeLessThanOrEqual(1);
    expect(pageScroll.y).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('master-251-test-ready.png') });

    const chordGuide = testGuide(page).getByRole('button', { name: 'コード名のみ', exact: true });
    await chordGuide.click();
    await expect(chordGuide).toHaveAttribute('aria-pressed', 'true');
    await expect(root(page)).toHaveAttribute(testState, 'ready');
    await expectNoAnswer(page);
    await expect(beats(page).locator('[data-current]')).toHaveCount(0);
    expect(await evidence(page), 'opening the cell and choosing a guide are silent and do not write').toEqual(before);

    await cancelButton(page).click();
    await expect(root(page).getByTestId('master251-matrix')).toBeVisible();
    await matrixCell(page).click();
    await expectReady(page);
    // Escape must work from the actual focused button, without first moving focus to body.
    await page.keyboard.press('Escape');
    await expect(root(page).getByTestId('master251-matrix')).toBeVisible();
    await expect(root(page).locator('.p29-cell')).toHaveCount(48);
    await expect(matrixCell(page)).toBeFocused();
    expect(await evidence(page), 'both ways of leaving the ready state are silent and do not write').toEqual(before);
  });
}

test('R6 Paper Master native Space starts one lap; repeated activation yields one real independent receipt', async ({ page }) => {
  await openPaperTest(page, { width: 1440, height: 900 }, true);
  const before = await evidence(page);
  const attemptCounts = await attemptsByCell(page);
  await matrixCell(page).click();
  await expectReady(page);
  await expectNoAnswer(page);
  const target = targetForMasterRange(CELL, 'original');
  await expect(root(page).locator('.p29-chord > b')).toHaveText(target.chords.map(chord => chord.symbol));
  expect(await evidence(page)).toEqual(before);

  // Attempt a second activation in the same event turn. Native Space yields a trusted click. Chromium may
  // legitimately suppress the nested click on a disabled/reentrant button; record the attempt separately.
  await startButton(page).evaluate(el => {
    const probe = (window as typeof window & { __masterPreStartProbe: Probe }).__masterPreStartProbe;
    el.addEventListener('click', event => { probe.activations.push(event.isTrusted); });
    el.addEventListener('click', () => {
      probe.duplicateRequests += 1;
      (el as HTMLButtonElement).click();
    }, { once: true });
  });
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  const activation = await page.evaluate(() => (window as typeof window & { __masterPreStartProbe: Probe }).__masterPreStartProbe);
  expect(activation.duplicateRequests).toBe(1);
  expect([[true], [true, false]]).toContainEqual(activation.activations);
  await expect(root(page)).toHaveAttribute(testState, 'running');
  await expect.poll(async () => (await evidence(page)).audioStarts, { timeout: 12_000 }).toBeGreaterThan(before.audioStarts);
  const played = await playLap(page);
  expect(played.cell).toBe(CELL);
  await releaseAll(page, played);

  const result = page.getByTestId('master251-test-result');
  await expect(result).toContainText('3つとも揃いました', { timeout: 12_000 });
  await expect(result).toContainText('ヒントなしの回として記録');
  await expect(root(page)).toHaveAttribute(testState, 'result');
  const map = result.getByRole('button', { name: 'マップに戻る', exact: true });
  await expect(map).toBeFocused();
  await expect.poll(() => attemptsByCell(page)).toEqual({ ...attemptCounts, [CELL]: attemptCounts[CELL]! + 1 });
  const saved = await storedCell(page, CELL);
  expect(saved.successes).toBe(2);
  expect(saved.learnedAt).toBe(LEARNED_AT);
  expect(saved.recent).toHaveLength(2);
  expect(saved.recent[0]).toEqual(PAST_ATTEMPT);
  expect(saved.recent[1]).toMatchObject({ ok: true, usedHint: false, bpm: 80 });
  expect((await evidence(page)).recordWrites).toBe(before.recordWrites + 1);

  await map.click();
  await expect(root(page).locator('.p29-cell')).toHaveCount(48);
  await expect(matrixCell(page)).toBeFocused();
  await expect(result).toHaveCount(0);
  expect((await evidence(page)).recordWrites).toBe(before.recordWrites + 1);
  expect(await storedCell(page, CELL)).toEqual(saved);

  // Re-enter using the actual home link after navigation; setup only seeds missing localStorage.
  await openMaster(page, { link: 'test' });
  await expect(matrixCell(page)).toHaveAttribute('data-status', 'passed');
  expect(await storedCell(page, CELL)).toEqual(saved);
});
