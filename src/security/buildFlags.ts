/**
 * V434-R1 M-25-1: Tauri sets `TAURI_ENV_DEBUG`; only `1`/`true` (any case) mean a debug build. A value of `0`
 * or `false` is not debug, and the old truthiness test built a production bundle unminified with source maps.
 */
export function isDebugBuild(value: string | undefined): boolean {
  const normalized = value?.toLowerCase();
  return normalized === "1" || normalized === "true";
}
