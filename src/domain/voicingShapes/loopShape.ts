/**
 * TL-01: Voicing Loop's own choices = the five shared shapes + 「トップライン」.
 * The shared `GeneratedShapeChoice` (text intake's dock, keys 1–5, the 4,320 golden cases and the Vault's
 * `text-shape-v1:` snapshots) is NOT widened: only Voicing Loop's memory (`loop-vault:voicing-loop-shape:v1`)
 * reads and writes "topline". An older version reading "topline" falls back to 基本 (its parser rejects it).
 */
import type { GeneratedShapeChoice, GeneratedShapeOptions } from ".";
import { parseStoredShapeOptions } from "./shapeIds";

export type VoicingLoopShapeChoice = GeneratedShapeChoice | "topline";
export interface VoicingLoopShapeOptions extends Omit<GeneratedShapeOptions, "shape"> {
  readonly shape: VoicingLoopShapeChoice;
}

export const TOPLINE_LABEL = "トップライン";
export const TOPLINE_DESCRIPTION = "上の音の流れを先に決めて、下に和音を添える";

/** The Voicing Loop shape memory; "topline" keeps its two parts, everything else is the shared parser. */
export function parseVoicingLoopShapeOptions(raw: string | null | undefined): VoicingLoopShapeOptions {
  if (raw) {
    try {
      const value = JSON.parse(raw) as Partial<Record<keyof GeneratedShapeOptions, unknown>>;
      if (value.shape === "topline") {
        return { shape: "topline", tension: value.tension === true, spread: value.spread === true, rootlessOrder: "auto" };
      }
    } catch { /* the shared parser answers 基本 */ }
  }
  return parseStoredShapeOptions(raw);
}
