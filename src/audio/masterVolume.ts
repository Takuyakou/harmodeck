import type { Gain } from "tone";
import { getAppBus } from "./audioBuses";
import { holdGainAt } from "./outputFade";

const storageKey = "loop-vault:master-volume:v1";
const minimumDecibels = -60;

export const DEFAULT_MASTER_VOLUME = 100;

/**
 * V433 FIX1 §3: every volume change is a short ramp instead of a step. A step in the gain is heard as a click on a
 * sounding instrument (the reported electric-piano noise), so the value is held where it is with
 * `cancelAndHoldAtTime` and then ramped over this long. A second change made while the ramp runs cancels the old
 * one and continues from the value reached so far.
 */
export const VOLUME_RAMP_SECONDS = 0.03;

/** The parameter of a `Tone.Gain` the volume is applied to (narrow enough for a fake in the unit tests). */
export interface VolumeParam {
  value: number;
  cancelAndHoldAtTime?(time: number): unknown;
  cancelScheduledValues?(time: number): unknown;
  setValueAtTime?(value: number, time: number): unknown;
  getValueAtTime?(time: number): number;
  linearRampToValueAtTime(value: number, time: number): unknown;
}

/** What a bus offers the volume path: its gain parameter and the audio time "now" means. */
export interface VolumeTarget {
  readonly gain: VolumeParam;
  immediate(): number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeMasterVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_MASTER_VOLUME;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function masterVolumePercentToDb(percent: number): number {
  const normalized = normalizeMasterVolume(percent);
  if (normalized === 0) return minimumDecibels;
  return Math.max(minimumDecibels, 20 * Math.log10(normalized / 100));
}

/** The linear gain a percentage means. 0 is silence (the old path's mute), not the -60 dB floor. */
export function masterVolumePercentToGain(percent: number): number {
  const normalized = normalizeMasterVolume(percent);
  return normalized === 0 ? 0 : 10 ** (masterVolumePercentToDb(normalized) / 20);
}

export function loadMasterVolume(
  storage: StorageLike = window.localStorage,
): number {
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return DEFAULT_MASTER_VOLUME;
    const parsed = JSON.parse(raw) as { version?: unknown; volume?: unknown };
    return parsed.version === 1
      ? normalizeMasterVolume(parsed.volume)
      : DEFAULT_MASTER_VOLUME;
  } catch {
    return DEFAULT_MASTER_VOLUME;
  }
}

export function saveMasterVolume(
  volume: number,
  storage: StorageLike = window.localStorage,
): void {
  try {
    storage.setItem(storageKey, JSON.stringify({
      version: 1,
      volume: normalizeMasterVolume(volume),
    }));
  } catch {
    // Audio remains usable when local preferences cannot be persisted.
  }
}

/** The last gain this module booked for a parameter, so an unchanged request never re-books a ramp. */
const lastBookedGain = new WeakMap<VolumeParam, number>();

/**
 * V433 FIX1 §3: bring one bus to `percent` (or to silence while `muted`) smoothly. This is the one path every knob,
 * every mute and the startup restore use; a fraction of a percent is skipped only when nothing was booked for it.
 */
export function applyVolumeLevel(percent: number, muted: boolean, target: VolumeTarget): void {
  const param = target.gain;
  const linear = muted ? 0 : masterVolumePercentToGain(percent);
  const booked = lastBookedGain.get(param);
  // The bus starts at 1 (0 dB): an unchanged value at startup needs no ramp at all.
  if (booked === undefined ? Math.abs(param.value - linear) < 1e-6 : Math.abs(booked - linear) < 1e-6) {
    lastBookedGain.set(param, linear);
    return;
  }
  lastBookedGain.set(param, linear);

  const now = target.immediate();
  const end = now + VOLUME_RAMP_SECONDS;
  // Hold the value the ramp has reached (never jump back to where it began), then ramp on from there.
  if (holdGainAt(param as unknown as Gain["gain"], now)) {
    param.linearRampToValueAtTime(linear, end);
    return;
  }
  // Old path: a parameter without `cancelAndHoldAtTime`.
  const held = typeof param.getValueAtTime === "function" ? param.getValueAtTime(now) : param.value;
  param.cancelScheduledValues?.(now);
  param.setValueAtTime?.(held, now);
  param.linearRampToValueAtTime(linear, end);
}

/**
 * V433 FIX1 §3: the app bus's volume. `muted` comes from the header's 「アプリの音」 mute button; the stored
 * percentage itself is never changed by a mute.
 */
export function applyMasterVolume(
  volume: number,
  target: VolumeTarget = getAppBus(),
  muted = false,
): void {
  applyVolumeLevel(normalizeMasterVolume(volume), muted, target);
}
