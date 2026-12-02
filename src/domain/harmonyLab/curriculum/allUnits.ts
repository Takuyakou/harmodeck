/**
 * P27-03: the one catalog of all four tracks (19 units, 64 drills). The home, the map, the stage, the resume and the
 * Chord Dojo's 続きから all ask this module, so a unit that exists here is exactly a unit the UI can open. The raw
 * music stays inside each `trackX.ts`; this file only merges their lookups in curriculum order.
 */
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta, TrackId } from "../types";
import type { DrillSpec } from "./builder";
import { unitNumber } from "./catalog";
import { getTrack1Drill, getTrack1Units, getDrillSpec as getTrack1Spec } from "./track1";
import { getTrack2Drill, getTrack2Units, getDrillSpec as getTrack2Spec } from "./track2";
import { getTrack3Drill, getTrack3Units, getDrillSpec as getTrack3Spec } from "./track3";
import { getTrack4Drill, getTrack4Units, getDrillSpec as getTrack4Spec } from "./track4";

/** The four tracks, in curriculum order. */
export const HARMONY_TRACK_IDS: readonly TrackId[] = ["T1", "T2", "T3", "T4"];

const TRACK_UNITS: Readonly<Record<TrackId, () => readonly HarmonyUnitMeta[]>> = {
  T1: getTrack1Units,
  T2: getTrack2Units,
  T3: getTrack3Units,
  T4: getTrack4Units,
};

const TRACK_DRILL: Readonly<Record<TrackId, (unitId: string, drillId: string) => HarmonyDrillMeta | undefined>> = {
  T1: getTrack1Drill,
  T2: getTrack2Drill,
  T3: getTrack3Drill,
  T4: getTrack4Drill,
};

const TRACK_SPEC: Readonly<Record<TrackId, (unitId: string, drillId: string, key?: HarmonyKey) => DrillSpec | undefined>> = {
  T1: getTrack1Spec,
  T2: getTrack2Spec,
  T3: getTrack3Spec,
  T4: getTrack4Spec,
};

const UNITS: readonly HarmonyUnitMeta[] = HARMONY_TRACK_IDS
  .flatMap((trackId) => TRACK_UNITS[trackId]())
  .sort((left, right) => unitNumber(left.unitId) - unitNumber(right.unitId));

/** The unit a drill belongs to (`undefined` for an id no track owns). */
const TRACK_OF_UNIT: ReadonlyMap<string, TrackId> = new Map(UNITS.map((unit) => [unit.unitId, unit.trackId]));

/** All 19 units, in curriculum order (Track 1 through Track 4; V410-01's Units 18–19 sit after Unit 17). */
export function getAllUnits(): readonly HarmonyUnitMeta[] {
  return UNITS;
}

/** One track's units (empty for an unknown track). */
export function getUnitsByTrack(trackId: TrackId): readonly HarmonyUnitMeta[] {
  return UNITS.filter((unit) => unit.trackId === trackId);
}

/** The unit with this slug, if it is one of the 19. */
export function getHarmonyUnit(unitId: string): HarmonyUnitMeta | undefined {
  return UNITS.find((unit) => unit.unitId === unitId);
}

/** A drill's invariant words, from whichever track owns it. */
export function getDrillMeta(unitId: string, drillId: string): HarmonyDrillMeta | undefined {
  const trackId = TRACK_OF_UNIT.get(unitId);
  return trackId === undefined ? undefined : TRACK_DRILL[trackId](unitId, drillId);
}

/** All 64 drills, in curriculum order (the Chord Dojo's fallback reads the first one). */
export function allHarmonyDrills(): readonly HarmonyDrillMeta[] {
  return UNITS.flatMap((unit) => unit.drills);
}

/** One drill at one key (defaults to the drill's first recommended key). */
export function getDrillSpec(unitId: string, drillId: string, key?: HarmonyKey): DrillSpec | undefined {
  const trackId = TRACK_OF_UNIT.get(unitId);
  return trackId === undefined ? undefined : TRACK_SPEC[trackId](unitId, drillId, key);
}

/** The next small task, crossing the unit (and the track) boundary at the end. */
export interface HarmonyNextStep {
  readonly unitId: string;
  readonly drillId: string;
  /** True when this is the next unit's first drill (the last drill of a unit). */
  readonly nextUnit: boolean;
}

/** The drill after this one across all 19 units (`undefined` after the very last one). */
export function nextHarmonyStep(unitId: string, drillId: string): HarmonyNextStep | undefined {
  const unitIndex = UNITS.findIndex((unit) => unit.unitId === unitId);
  if (unitIndex < 0) return undefined;
  const unit = UNITS[unitIndex]!;
  const drillIndex = unit.drills.findIndex((drill) => drill.drillId === drillId);
  if (drillIndex < 0) return undefined;
  const nextDrill = unit.drills[drillIndex + 1];
  if (nextDrill) return { unitId, drillId: nextDrill.drillId, nextUnit: false };
  const nextUnit = UNITS[unitIndex + 1];
  const first = nextUnit?.drills[0];
  return nextUnit && first ? { unitId: nextUnit.unitId, drillId: first.drillId, nextUnit: true } : undefined;
}

/** The track's own number for the UI (`T2` → `2`). */
export function harmonyTrackNumber(trackId: TrackId): string {
  return trackId.replace(/^T/, "");
}
