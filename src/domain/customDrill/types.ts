import type { ChordSymbol } from "../types";

export const CUSTOM_DRILL_APP = "loopvault-custom-drill" as const;
export const CUSTOM_DRILL_NAMESPACE = "custom-drill" as const;

export type DrillKind = "comping" | "sequence";
export type SlotsPerBeat = 2 | 3 | 4;
export type DrillTimeSignature = "4/4" | "3/4";
export type DrillShape = "shell" | "rootless" | "triad" | "quartal";

export interface DrillPackBaseV1 {
  readonly schemaVersion: 1;
  readonly title: string;
  readonly goal: string;
  readonly focus: string;
  readonly tags?: readonly string[];
  readonly key: string;
  readonly timeSignature: DrillTimeSignature;
  readonly bpm: number;
  readonly slotsPerBeat: SlotsPerBeat;
  readonly swing?: number;
  readonly chart: string;
}

export interface CompingPackV1 extends DrillPackBaseV1 {
  readonly kind: "comping";
  readonly voicing?: { readonly shape: DrillShape; readonly tension?: boolean };
  /**
   * V420-UI-1: the right hand's voicing of each chord of the chart, in order ("A3 C4 E4 G4"). When written, these are the
   * model and `voicing` is not used; when absent, the app builds them from `voicing`.
   */
  readonly voicings?: readonly string[];
  readonly pattern: { readonly rh: readonly string[]; readonly lh?: readonly string[] };
}

export interface SequencePackV1 extends DrillPackBaseV1 {
  readonly kind: "sequence";
  readonly hand: "rh" | "lh";
  readonly lines: readonly string[];
}

export type DrillPackV1 = CompingPackV1 | SequencePackV1;

export interface ProgressionImportV1 {
  readonly schemaVersion: 1;
  readonly kind: "progression";
  readonly title: string;
  readonly key: string;
  readonly timeSignature: DrillTimeSignature;
  readonly bpm: number;
  readonly chart: string;
  readonly memo?: string;
}

/** One chord of the chart, in slots from the start of the lap. */
export interface DrillChartChord {
  readonly chord: ChordSymbol;
  readonly label: string;
  readonly startSlot: number;
  readonly endSlot: number;
}

/** 1 = 聴く … 5 = クリックが消える (comping) / 別のキー (sequence). */
export type DrillStage = 1 | 2 | 3 | 4 | 5;
