import { expect, type Page } from '@playwright/test';
import { emptyStore } from '../../src/domain/chordDojo/store';
import type { Master251Prefs } from '../../src/domain/master251/loopPrefs';
import { DEFAULT_MASTER251_PREFS } from '../../src/domain/master251/loopPrefs';
import { cellKey, emptyMaster, targetForCell, type CellKey, type MasterCell, type MasterRange, type MasterStore } from '../../src/domain/master251/model';
import { targetForMasterRange } from '../../src/domain/master251/register';
import { openDojo, type MidiControl } from './p12';

/**
 * P29-01: the 2-5-1 Master is one eight-beat loop per key (ii 2 · V 2 · I 4) played on the shared transport.
 * The tests drive the synthetic MIDI the loop judges and read the records the loop writes.
 */
export const STORAGE = 'loop-vault:chord-dojo-txt-jazz-v1:data';
export const PREFS = 'loop-vault:master251-prefs:v1';
export const RECENT = 'loop-vault:dojo-recent:v1';

/** Seed 「続きから」 with a new-shape Master choice (the home card reads it for its label and its links). */
export async function seedRecentMaster(page: Page, choice: { tab: 'turn' | 'grab' | 'test'; form: 'A' | 'B' | 'C' | 'D'; range: 'original' | 'octave-down'; routeId: string }) {
 await page.addInitScript(({ key, choice }) => localStorage.setItem(key, JSON.stringify({
  version: 1,
  entries: [{ kind: 'master', id: 'master251', master: choice, at: '2026-12-01T00:00:00.000Z' }],
 })), { key: RECENT, choice });
}

export const emit = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on, 0), { notes: [...notes], on });

/** Release what the next chord does not keep, then press what it adds (the shared-note way the loop forgives). */
export async function pressChord(page: Page, notes: readonly number[], previous: readonly number[] = []) {
  const drop = previous.filter((note) => !notes.includes(note));
  const add = notes.filter((note) => !previous.includes(note));
  if (drop.length) await emit(page, drop, false);
  if (add.length) await emit(page, add, true);
}

export function masterFile(mutate?: (master: MasterStore) => void): ReturnType<typeof emptyStore> {
  const file = emptyStore();
  file.master251 = emptyMaster();
  mutate?.(file.master251);
  return file;
}

/** Every cell learned (the old fixtures' `learnedAt` seed) — the new screen shows it only as key shading. */
export function learnAll(master: MasterStore, status: 'learning' | 'passed' = 'passed') {
  for (const cell of Object.values(master.cells)) {
    cell.learnedAt = '2026-10-01T00:00:00Z';
    cell.status = status;
  }
}

export function setCell(master: MasterStore, id: CellKey, patch: Partial<MasterCell>) {
  Object.assign(master.cells[id], patch);
}

export interface OpenMasterOptions {
  readonly file?: ReturnType<typeof emptyStore>;
  readonly master?: (master: MasterStore) => void;
  readonly prefs?: Partial<Master251Prefs>;
  /** Open through a home card link instead of 続きから (the direct tab entrances). */
  readonly link?: 'turn' | 'grab' | 'test';
  readonly midi?: boolean;
  /** Stop on the Chord Dojo home so the card itself can be read before a link is followed. */
  readonly homeOnly?: boolean;
}

export async function openMaster(page: Page, options: OpenMasterOptions = {}) {
  const file = options.file ?? masterFile(options.master);
  const prefs: Master251Prefs = { ...DEFAULT_MASTER251_PREFS, ...options.prefs };
  await page.addInitScript(({ file, prefs, storage, prefsKey }) => {
    if (!localStorage.getItem(storage)) localStorage.setItem(storage, JSON.stringify(file));
    // Only the first navigation seeds the settings: a reload has to keep whatever the screen saved.
    if (!localStorage.getItem(prefsKey)) localStorage.setItem(prefsKey, JSON.stringify(prefs));
  }, { file, prefs, storage: STORAGE, prefsKey: PREFS });
  await openDojo(page, options.midi === false ? 'no-midi' : 'midi');
  const card = page.getByTestId('home-master');
  await expect(card).toBeVisible();
  if (options.homeOnly) return file.master251;
  if (options.link) await card.getByRole('button', { name: options.link === 'turn' ? 'まわす' : options.link === 'grab' ? 'つかむ' : 'ためす', exact: true }).click();
  else await page.getByRole('button', { name: '2-5-1 Master 続きから' }).click();
  await expect(page.getByTestId('master251')).toBeVisible();
  return file.master251;
}

export const root = (page: Page) => page.getByTestId('master251');

export async function storedMaster(page: Page): Promise<MasterStore> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).master251 as MasterStore, STORAGE);
}

/**
 * The record bank of a range. 原音域 is the store's own cells; 1オクターブ下 lives in `octaveDown`, which does not
 * exist until the range has been used or saved once — read that as the empty 48-cell bank it will be.
 */
async function bank(page: Page, range: MasterRange): Promise<Record<string, MasterCell>> {
 const cells = await page.evaluate(({ key, range }) => {
  const master = JSON.parse(localStorage.getItem(key)!).master251 as MasterStore;
  return (range === 'octave-down' ? master.octaveDown : master)?.cells ?? null;
 }, { key: STORAGE, range });
 return cells ?? emptyMaster().cells;
}

/** The record bank the current range writes to (原音域 is the store's own cells, 1オクターブ下 is `octaveDown`). */
export async function storedCell(page: Page, id: CellKey, range: MasterRange = 'original'): Promise<MasterCell> {
 return (await bank(page, range))[id]!;
}

export async function storedPrefs(page: Page): Promise<Master251Prefs> {
 return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as Master251Prefs, PREFS);
}

/** Sum of the attempts over the 48 cells of a range: the "no record" checks read this. */
export async function totalAttempts(page: Page, range: MasterRange = 'original'): Promise<number> {
 return Object.values(await bank(page, range)).reduce((sum, cell) => sum + cell.attempts, 0);
}

/** Every (cell, attempts) pair, so a check can prove that no cell at all moved. */
export async function attemptsByCell(page: Page, range: MasterRange = 'original'): Promise<Record<string, number>> {
 return Object.fromEntries(Object.entries(await bank(page, range)).map(([id, cell]) => [id, cell.attempts]));
}

/**
 * The chord the loop is sounding now: read from the eight-beat strip, which is the only live indicator in ためす
 * too (the cards there keep showing the auditioned chord). -1 while the loop is counting in or in the two
 * preparation beats of I.
 */
export async function liveDegree(page: Page): Promise<number> {
  const group = await page.evaluate(() => document.querySelector('.p29-beat[data-current]')?.getAttribute('data-group') ?? 'none');
  return group === 'ii' ? 0 : group === 'V' ? 1 : group === 'I' ? 2 : -1;
}

export async function waitDegree(page: Page, degree: number, timeout = 20_000) {
  await expect.poll(() => liveDegree(page), { timeout, intervals: [40, 60, 80] }).toBe(degree);
}

/** Every text the status line showed between two reads — the miss line is a single tick, so a plain poll can miss it. */
export async function watchStatus(page: Page): Promise<void> {
  await page.evaluate(() => {
    const element = document.querySelector('[data-testid="master251-status"]');
    const log: string[] = [];
    (window as unknown as { __master251Status: string[] }).__master251Status = log;
    if (!element) return;
    const push = () => {
      const text = element.textContent ?? '';
      if (log[log.length - 1] !== text) log.push(text);
    };
    push();
    new MutationObserver(push).observe(element, { childList: true, characterData: true, subtree: true });
  });
}

export async function statusLog(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __master251Status?: string[] }).__master251Status ?? []);
}

export interface PlayedLap {
  readonly cell: CellKey;
  readonly notes: readonly (readonly number[])[];
}

/**
 * Play ii, V and I inside their windows of the key the loop is on now. The notes are the answer the screen
 * judges (原音域 or 1オクターブ下), and each chord is held until the next one.
 */
export async function playLap(page: Page, options: { readonly from?: number; readonly timeout?: number } = {}): Promise<PlayedLap> {
  const cell = (await root(page).getAttribute('data-cell')) as CellKey;
  const range = (await root(page).getAttribute('data-range')) as MasterRange;
  const target = targetForMasterRange(cell, range);
  const notes = target.chords.map((chord) => chord.notes);
  let previous: readonly number[] = [];
  for (let degree = options.from ?? 0; degree < 3; degree += 1) {
    await waitDegree(page, degree, options.timeout);
    await pressChord(page, notes[degree]!, previous);
    // The loop only marks a card the moment it settled inside the window.
    await expect(page.locator('.p29-chord').nth(degree)).toHaveAttribute('data-hit', 'true', { timeout: 4_000 });
    previous = notes[degree]!;
  }
  return { cell, notes };
}

/** Play only the ii chord of the lap now running and let the other two go by. */
export async function playFirstChord(page: Page, timeout = 20_000) {
  const cell = (await root(page).getAttribute('data-cell')) as CellKey;
  const range = (await root(page).getAttribute('data-range')) as MasterRange;
  const target = targetForMasterRange(cell, range);
  await waitDegree(page, 0, timeout);
  await emit(page, target.chords[0].notes);
  return { cell, target };
}

/** Release everything the lap held so the next one starts from a clean key set. */
export async function releaseAll(page: Page, played: PlayedLap) {
  await emit(page, played.notes[2], false);
}

/** The loop has finished this key's eight beats: the record write is asynchronous, so wait for it. */
export async function waitRecorded(page: Page, id: CellKey, previous: number, range: MasterRange = 'original', timeout = 20_000) {
  await expect.poll(async () => (await storedCell(page, id, range)).attempts, { timeout }).toBeGreaterThan(previous);
}

/** Move the focus off the controls so the screen's own Escape / Space keys are heard. */
export async function focusBody(page: Page) {
  await page.locator('body').evaluate((element) => { element.tabIndex = -1; element.focus({ preventScroll: true }); });
}

/** Start the loop from the play button (a real user gesture for the audio context). */
export async function startTurn(page: Page) {
  await page.getByTestId('master251-play').click();
  await expect(root(page)).toHaveAttribute('data-phase', 'playing');
}

export async function stopTurn(page: Page) {
  await page.getByTestId('master251-play').click();
  await expect(root(page)).toHaveAttribute('data-phase', 'idle');
}

/** Answers must not be on the screen: no keyboard guide, no staff, no fingering, no note names. */
export async function expectNoAnswer(page: Page) {
  await expect(page.locator('[data-answer-marker]')).toHaveCount(0);
  await expect(page.locator('[data-finger-label]')).toHaveCount(0);
  await expect(page.locator('[data-score-midi]')).toHaveCount(0);
  await expect(page.locator('.dojo-grand-staff')).toHaveCount(0);
  await expect(page.locator('.p29-staff')).toHaveCount(0);
}

export { targetForCell, targetForMasterRange, cellKey };
