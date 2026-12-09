// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createLiveNoteState, reduceLiveNoteState, soundingNotes, type LiveMidiSoundEvent } from '../../domain/liveMidi';
import type { LiveMidiStoreState } from '../../liveMidi/liveMidiStore';
import { startDojoPianoInput, hasDojoMidiInput } from './midiInput';

const make = () => createStore<LiveMidiStoreState>(() => ({
  active: true,
  status: 'connected',
  selected: { backendId: 'synthetic', name: 'synthetic', index: 0 },
  notes: createLiveNoteState(),
  soundEvents: [],
  recordAudioScheduled: vi.fn(),
} as unknown as LiveMidiStoreState));

interface FakeMonitor {
  readonly attacks: Array<[number, number]>;
  readonly releases: number[];
  readonly stop: ReturnType<typeof vi.fn>;
  readonly dispose: ReturnType<typeof vi.fn>;
}

const fake = (): FakeMonitor => {
  const monitor: FakeMonitor = {
    attacks: [],
    releases: [],
    stop: vi.fn(() => { monitor.attacks.length = 0; monitor.releases.length = 0; }),
    dispose: vi.fn(),
  };
  return Object.assign(monitor, {
    noteOn(pitch: number, velocity: number) { monitor.attacks.push([pitch, velocity]); },
    noteOff(pitch: number) { monitor.releases.push(pitch); },
  });
};

/** One MIDI event as the store would fold it: the note state and the batch's sounding changes together. */
function event(store: ReturnType<typeof make>, status: number, note: number, velocity = 90, channel = 0) {
  const state = store.getState();
  const before = new Set(soundingNotes(state.notes));
  const notes = reduceLiveNoteState(state.notes, { timestampMs: 0, status, channel, data1: note, data2: velocity });
  const after = new Set(soundingNotes(notes));
  const soundEvents: LiveMidiSoundEvent[] = [];
  for (const pitch of after) if (!before.has(pitch)) soundEvents.push({ kind: 'attack', note: pitch, velocity, timestampMs: 0 });
  for (const pitch of before) if (!after.has(pitch)) soundEvents.push({ kind: 'release', note: pitch, velocity: 0, timestampMs: 0 });
  store.setState({ notes, soundEvents });
}

describe('Dojo sampled piano lifetime', () => {
  it('requires active input and an actual selected device', () => {
    const s = make().getState();
    expect(hasDojoMidiInput(s)).toBe(true);
    expect(hasDojoMidiInput({ ...s, active: false })).toBe(false);
    expect(hasDojoMidiInput({ ...s, selected: undefined })).toBe(false);
  });

  it('sounds each attack with its velocity, deduplicates channels and is released by a note-off', async () => {
    const s = make();
    const m = fake();
    const ready = vi.fn();
    const close = startDojoPianoInput(ready, s, async () => m as never);
    await Promise.resolve();
    expect(ready).toHaveBeenCalledWith('ready');
    event(s, 144, 60, 105);
    expect(m.attacks).toEqual([[60, 105]]);
    // The same pitch on another channel is already sounding: no second attack.
    event(s, 144, 60, 90, 1);
    expect(m.attacks).toHaveLength(1);
    event(s, 128, 60, 0, 0);
    expect(m.releases).toEqual([]);
    event(s, 128, 60, 0, 1);
    expect(m.releases).toEqual([60]);
    close();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('keeps a pedal voice sounding and releases it when the pedal goes up', async () => {
    const s = make();
    const m = fake();
    const close = startDojoPianoInput(vi.fn(), s, async () => m as never);
    await Promise.resolve();
    event(s, 144, 60);
    event(s, 176, 64, 127);
    event(s, 128, 60);
    expect(m.releases).toEqual([]);
    event(s, 176, 64, 0);
    expect(m.releases).toEqual([60]);
    close();
  });

  it('immediately stops on disconnect or device replacement', async () => {
    const s = make();
    const m = fake();
    const close = startDojoPianoInput(vi.fn(), s, async () => m as never);
    await Promise.resolve();
    event(s, 144, 60);
    s.setState({ status: 'disconnected' });
    expect(m.stop).toHaveBeenCalled();
    s.setState({ status: 'connected', selected: { backendId: 'second', name: 'second', index: 1 } });
    expect(m.attacks).toHaveLength(0);
    close();
  });

  it('disposes a late factory after exit without callbacks or a zombie subscription', async () => {
    const s = make();
    const m = fake();
    const ready = vi.fn();
    let resolve!: (value: FakeMonitor) => void;
    const close = startDojoPianoInput(ready, s, () => new Promise((r) => { resolve = r; }) as never);
    close();
    resolve(m);
    await Promise.resolve();
    event(s, 144, 60);
    expect(m.dispose).toHaveBeenCalledOnce();
    expect(m.attacks).toHaveLength(0);
    expect(ready).not.toHaveBeenCalled();
  });

  it('reports loading failure and keeps the notes held at entry silent until a fresh attack', async () => {
    const s = make();
    const state = vi.fn();
    const failed = startDojoPianoInput(state, s, async () => { throw Error('synthetic'); });
    await Promise.resolve();
    expect(state).toHaveBeenCalledWith('error');
    failed();
    event(s, 144, 60);
    event(s, 128, 60);
    const m = fake();
    const close = startDojoPianoInput(vi.fn(), s, async () => m as never);
    await Promise.resolve();
    expect(m.attacks).toHaveLength(0);
    event(s, 144, 62);
    expect(m.attacks).toEqual([[62, 90]]);
    close();
  });

  it('keeps a warm graph while muting preview input and resumes only fresh note-ons', async () => {
    const s = make();
    const m = fake();
    const create = vi.fn(async () => m as never);
    const close = startDojoPianoInput(vi.fn(), s, create);
    await Promise.resolve();
    event(s, 144, 60);
    close.setMuted(true);
    expect(m.stop).toHaveBeenCalled();
    event(s, 144, 64);
    expect(m.attacks).toHaveLength(0);
    close.setMuted(false);
    event(s, 144, 67);
    expect(m.attacks).toEqual([[67, 90]]);
    close.reset();
    event(s, 144, 69);
    expect(m.attacks).toEqual([[69, 90]]);
    expect(create).toHaveBeenCalledOnce();
    expect(m.dispose).not.toHaveBeenCalled();
    close();
    expect(m.dispose).toHaveBeenCalledOnce();
  });

  it('sounds a note pressed and released inside one batch, briefly', async () => {
    const s = make();
    const m = fake();
    const close = startDojoPianoInput(vi.fn(), s, async () => m as never);
    await Promise.resolve();
    // A whole press and release in one batch: two events, no held key at the end.
    const state = s.getState();
    const notes = reduceLiveNoteState(
      reduceLiveNoteState(state.notes, { timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 }),
      { timestampMs: 4, status: 0x80, channel: 0, data1: 60, data2: 0 },
    );
    s.setState({
      notes,
      soundEvents: [
        { kind: 'attack', note: 60, velocity: 100, timestampMs: 0 },
        { kind: 'release', note: 60, velocity: 0, timestampMs: 4 },
      ],
    });
    expect(m.attacks).toEqual([[60, 100]]);
    expect(m.releases).toEqual([60]);
    close();
  });
});
