/** V420-CD: the e2e probe (`?cdprobe`, test builds only): where the lap's targets are, in epoch ms. */
import type { DrillTarget, DrillTimeline } from "../../domain/customDrill/timeline";

export interface DrillProbeTarget { readonly atMs: number; readonly pitches: readonly number[] }
export interface DrillProbe {
  readonly kind: "calibration" | "lap";
  readonly firstLapEpochMs: number;
  readonly lapMs: number;
  readonly offsetMs: number;
  readonly targets: readonly DrillProbeTarget[];
}

export function targetPitches(target: DrillTarget): number[] {
  if (target.expect.kind === "chord") return [...target.expect.model];
  if (target.expect.kind === "pc") return [target.expect.model];
  return [target.expect.pitch];
}

export function lapTargets(timeline: DrillTimeline): DrillProbeTarget[] {
  return timeline.targets.map((target) => ({ atMs: target.atMs, pitches: targetPitches(target) }));
}

/** Only in the test build and only with `cdprobe` in the URL; the production build drops this. */
export function publishDrillProbe(probe: DrillProbe): void {
  if (import.meta.env.VITE_P527_E2E_FIXTURE !== "1") return;
  if (!new URLSearchParams(window.location.search).has("cdprobe")) return;
  (window as typeof window & { __cdProbe?: DrillProbe }).__cdProbe = probe;
}
