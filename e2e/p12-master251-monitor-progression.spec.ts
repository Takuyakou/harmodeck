import {test,expect,type Page} from '@playwright/test';
import {openMaster,root,startTurn,stopTurn} from './helpers/master251Loop';

/**
 * The MIDI monitor on the P29 loop. The input piano is unchanged by the redesign (same shared live-note reducer),
 * so the same contracts hold: an attack is heard at once, a repeated NoteOn does not double the voice, the pedal
 * owns the release, and leaving the screen stops the input voices.
 */
interface Probe { starts: Array<{ leadMs: number; at: number; state: AudioContextState }>; stops: number; contexts: AudioContext[] }

async function probe(page: Page) {
 await page.addInitScript(() => {
  const probe: Probe = { starts: [], stops: 0, contexts: [] };
  (window as unknown as { __masterMonitorProbe: Probe }).__masterMonitorProbe = probe;
  const Context = window.AudioContext;
  window.AudioContext = new Proxy(Context, {
   construct(target, args) { const context = Reflect.construct(target, args) as AudioContext; probe.contexts.push(context); return context; },
  });
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
   if (this.buffer && this.buffer.duration > 0.1) probe.starts.push({ leadMs: ((args[0] ?? 0) - this.context.currentTime) * 1000, at: performance.now(), state: this.context.state });
   return start.apply(this, args);
  };
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (...args: Parameters<typeof stop>) {
   if (this.buffer && this.buffer.duration > 0.1) probe.stops += 1;
   return stop.apply(this, args);
  };
 });
}
const emit = (page: Page, notes: readonly number[], on = true) =>
 page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: { emit: (notes: number[], on?: boolean, spread?: number) => void } }).__p12Midi.emit(notes, on, 0), { notes: [...notes], on });
const pedal = (page: Page, down: boolean) =>
 page.evaluate((down) => (window as typeof window & { __p12Midi: { pedal: (down: boolean) => void } }).__p12Midi.pedal(down), down);
const starts = (page: Page) => page.evaluate(() => (window as unknown as { __masterMonitorProbe: Probe }).__masterMonitorProbe.starts.length);
const stopCount = (page: Page) => page.evaluate(() => (window as unknown as { __masterMonitorProbe: Probe }).__masterMonitorProbe.stops);
const lastStart = (page: Page) => page.evaluate(() => (window as unknown as { __masterMonitorProbe: Probe }).__masterMonitorProbe.starts.at(-1)!);

test('Master MIDI monitor attacks immediately and deduplicates a repeated NoteOn', async ({page}) => {
 await probe(page);
 await openMaster(page, { prefs: { bpm: 120 } });
 await expect(root(page)).toHaveAttribute('data-audio', 'ready');
 const before = await starts(page);
 await emit(page, [60]);
 await expect.poll(() => starts(page)).toBe(before + 1);
 const first = await lastStart(page);
 expect(first.state).toBe('running');
 expect(first.leadMs).toBeLessThan(20);
 await emit(page, [60]);
 await page.waitForTimeout(120);
 expect(await starts(page)).toBe(before + 1);
 // Hearing the input is not playing: no record is written.
 await emit(page, [60], false);
 await page.waitForTimeout(300);
 expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).master251.cells['A:0'].attempts, 'loop-vault:chord-dojo-txt-jazz-v1:data')).toBe(0);
});

test('Master MIDI monitor follows the pedal independently of the judgement', async ({page}) => {
 await probe(page);
 await openMaster(page, { prefs: { bpm: 120 } });
 await emit(page, [60]);
 await expect.poll(() => starts(page)).toBeGreaterThan(0);
 await pedal(page, true);
 const stops = await stopCount(page);
 await emit(page, [60], false);
 await page.waitForTimeout(80);
 expect(await stopCount(page)).toBe(stops);
 await pedal(page, false);
 await expect.poll(() => stopCount(page)).toBeGreaterThan(stops);
});

test('Master MIDI monitor: a suspended audio context is reported and the loop re-arms it', async ({page}) => {
 await probe(page);
 await openMaster(page, { prefs: { bpm: 120 } });
 await expect(root(page)).toHaveAttribute('data-audio', 'ready');
 await page.evaluate(async () => { await (window as unknown as { __masterMonitorProbe: Probe }).__masterMonitorProbe.contexts[0]!.suspend(); });
 await expect(root(page)).toHaveAttribute('data-audio', 'suspended');
 // Starting the loop is a user gesture: it resumes the shared context and the input comes back.
 await startTurn(page);
 await expect(root(page)).toHaveAttribute('data-audio', 'ready');
 await stopTurn(page);
});

test('Master MIDI monitor: leaving the screen stops the input voices', async ({page}) => {
 await probe(page);
 await openMaster(page, { prefs: { bpm: 120 } });
 await emit(page, [60, 64, 67]);
 await expect.poll(() => starts(page)).toBeGreaterThanOrEqual(3);
 const stops = await stopCount(page);
 await page.getByTestId('dojo-back').click();
 await expect(page.getByTestId('master251')).toHaveCount(0);
 await expect.poll(() => stopCount(page)).toBeGreaterThan(stops);
});

test('Master MIDI monitor: the loop judges the held keys it hears, not the pedal-only sound', async ({page}) => {
 await openMaster(page, { prefs: { guide: 'chord', bpm: 120, routeId: 'single' } });
 await expect(root(page)).toHaveAttribute('data-audio', 'ready');
 await startTurn(page);
 await pedal(page, true);
 await emit(page, [36]);
 // A pedal-only note is neither judged nor recorded: the lap finishes with no hits.
 await page.waitForTimeout(8_000);
 await expect(root(page)).toHaveAttribute('data-phase', 'playing');
 expect(await page.evaluate((key) => Object.values(JSON.parse(localStorage.getItem(key)!).master251.cells).reduce((sum: number, cell) => sum + (cell as { attempts: number }).attempts, 0), 'loop-vault:chord-dojo-txt-jazz-v1:data')).toBe(0);
 await pedal(page, false);
 await emit(page, [36], false);
 await stopTurn(page);
});
