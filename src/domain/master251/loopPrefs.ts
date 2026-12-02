import { z } from "zod";
import type { MasterProgress } from "./model";

/**
 * P29-01: the new screen's own settings, kept out of DojoStore (its strict schema is not changed). A broken or
 * unreadable value falls back to all defaults; nothing here throws.
 */
export const MASTER251_ROUTE_IDS = ["fourth", "down", "white", "black", "weak", "single"] as const;
export type Master251RouteId = (typeof MASTER251_ROUTE_IDS)[number];

export const MASTER251_ROUTE_LABELS: Record<Master251RouteId, string> = {
  fourth: "4度1周",
  down: "全音下降",
  white: "白鍵中心",
  black: "黒鍵中心",
  weak: "苦手キーだけ",
  single: "1キー反復",
};

export const MASTER251_PREFS_KEY = "loop-vault:master251-prefs:v1";

const master251PrefsSchema = z.object({
  tab: z.enum(["turn", "grab", "test"]),
  form: z.enum(["A", "B", "C", "D"]),
  range: z.enum(["original", "octave-down"]),
  routeId: z.enum(MASTER251_ROUTE_IDS),
  bpm: z.number().int().min(40).max(140),
  guide: z.enum(["keys", "chord", "key"]),
  staffVisible: z.boolean(),
  bassOn: z.boolean(),
  clickOn: z.boolean(),
  modelSoundOn: z.boolean(),
}).strict();

export type Master251Prefs = z.infer<typeof master251PrefsSchema>;
export type Master251Tab = Master251Prefs["tab"];

export const DEFAULT_MASTER251_PREFS: Master251Prefs = {
  tab: "turn",
  form: "A",
  range: "original",
  routeId: "fourth",
  bpm: 80,
  guide: "keys",
  staffVisible: false,
  bassOn: true,
  clickOn: true,
  modelSoundOn: false,
};

/** The keys a route visits, in playing order. `weak` reads the record; `single` repeats the key now chosen. */
export function masterRouteKeys(routeId: Master251RouteId, options: { readonly progress?: MasterProgress; readonly key?: number } = {}): number[] {
  switch (routeId) {
    case "fourth": return [0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2, 7];
    case "down": return [0, 10, 8, 6, 4, 2, 1, 11, 9, 7, 5, 3];
    case "white": return [0, 5, 2, 7, 9, 4];
    case "black": return [10, 3, 8, 1, 6];
    case "weak": return weakMasterKeys(options.progress);
    case "single": return [(((options.key ?? 0) % 12) + 12) % 12];
  }
}

/** 復習待ち・失敗の多いキー (no record: 1・6・11). */
export function weakMasterKeys(progress?: MasterProgress): number[] {
  if (!progress) return [1, 6, 11];
  const weight = new Map<number, number>();
  for (const cell of Object.values(progress.cells)) {
    const failures = cell.recent.filter((attempt) => !attempt.ok).length;
    const score = (cell.reviewDue ? 2 : 0) + failures;
    if (score > 0) weight.set(cell.key, (weight.get(cell.key) ?? 0) + score);
  }
  const keys = [...weight.entries()].sort((left, right) => right[1] - left[1] || left[0] - right[0]).map(([key]) => key);
  return keys.length ? keys : [1, 6, 11];
}

type PrefsStorage = Pick<Storage, "getItem" | "setItem">;

function storageOrUndefined(): PrefsStorage | undefined {
  try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
}

export function readMaster251Prefs(storage: PrefsStorage | undefined = storageOrUndefined()): Master251Prefs {
  if (!storage) return { ...DEFAULT_MASTER251_PREFS };
  try {
    const raw = storage.getItem(MASTER251_PREFS_KEY);
    if (raw === null) return { ...DEFAULT_MASTER251_PREFS };
    const parsed = master251PrefsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_MASTER251_PREFS };
  } catch {
    return { ...DEFAULT_MASTER251_PREFS };
  }
}

export function writeMaster251Prefs(prefs: Master251Prefs, storage: PrefsStorage | undefined = storageOrUndefined()): void {
  if (!storage) return;
  try { storage.setItem(MASTER251_PREFS_KEY, JSON.stringify(prefs)); } catch { /* the setting only lives for this session */ }
}
