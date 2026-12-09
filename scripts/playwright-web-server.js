/* global process */

export const visualPlaywrightTestEnvironmentKey = "LOOP_VAULT_VISUAL_TEST";
/**
 * FULL only (V431s E-4): the DX runner builds one fixture, starts one `vite preview` and hands the same server to the
 * light, heavy and real-time passes. The passes must not start (or stop) a server of their own, so this switch wins
 * over the visual runner's usual no-reuse rule — that rule exists to keep a developer's stray server out of a run.
 */
export const sharedPreviewEnvironmentKey = "LOOP_VAULT_SHARED_PREVIEW";

export function shouldReusePlaywrightWebServer(environment = process.env) {
  if (environment[sharedPreviewEnvironmentKey] === "1") return true;
  return !environment.CI && environment[visualPlaywrightTestEnvironmentKey] !== "1";
}
