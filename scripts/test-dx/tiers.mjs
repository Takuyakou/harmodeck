/**
 * E2E test tiering for `npm run test:full` vs `npm run test:e2e:extended` / `npm run test:full:all`.
 *
 * Design rules:
 * - Every `e2e/*.spec.ts` belongs to exactly one bucket (`core`,
 *   `extendedLight`, `extendedHeavy`, or `extendedRealtimeAudio`).
 * - `extendedRealtimeAudio` holds the real-time audio specs that run with `--workers=1` after the heavy pass.
 * - Every current product area (Home, Capture/Text/Correction, Vault/Progression, Voicing Loop,
 *   Bass Practice, Chord Dojo, Guided Course P23-40/42/44+, MIDI connection, Settings, Command
 *   Palette), visual baselines, accessibility, keyboard, responsive, reduced-motion, and all
 *   `criticalUiSpecs` remain in `core`.
 * - Guided-course specs (P23-42 and later) are excluded from `EXTENDED_ARCHIVE_SPECS` so every
 *   active guided-course screen is checked on every `test:full` run.
 * - `extendedHeavy` keeps the load-sensitive tempo/sweep specs that require `--workers=2`.
 * - `extendedLight` holds multi-minute sweeps and superseded intermediate milestone specs whose
 *   current product contracts are already guarded by `core` specs (and still run on demand via
 *   `npm run test:e2e:extended`, `npm run test:full:all`, or `npm run test:feature`).
 * - A spec whose screen is gone or whose checks a current spec repeats is deleted, not parked here.
 *   A new regression adds a case to the spec that owns the screen instead of a new file.
 */

/**
 * P25 V41: real-time audio is measured or recorded as it plays, so these run one at a time after the heavy pass
 * (two at once starved the audio thread).
 */
// These measurements used to be in core. Keep running them on test:full as well.
// Sharing the audio thread with visual sweeps drops PCM quanta and delays animation frames.
export const CORE_AUDIO_SPECS = Object.freeze([
  "e2e/v431c-chord-changes.spec.ts",
  "e2e/v431o-editor-playthrough.spec.ts",
  "e2e/v431q-replay-clicks.spec.ts",
  "e2e/v431s-menu-common-bpm.spec.ts",
  "e2e/v431s-voicing-card-clicks.spec.ts",
  "e2e/v432-vl-cards.spec.ts",
  "e2e/v432-vl-sweep.spec.ts",
  "e2e/v433-b1-vl-card-peaks.spec.ts",
  "e2e/v433-b3-first-chord.spec.ts",
  "e2e/v450-u4-model.spec.ts",
]);

export const EXTENDED_REALTIME_AUDIO_SPECS = Object.freeze([
  ...CORE_AUDIO_SPECS,
  "e2e/dojo-display-judge.spec.ts",
  // P25 review 5: the synthetic microphone's analysis can pass 15s while other tests run.
  "e2e/phase13-bass-practice.spec.ts",
  "e2e/preview-fade.spec.ts",
]);

export const EXTENDED_HEAVY_SPECS = Object.freeze([
  "e2e/p12-master251-register.spec.ts",
  "e2e/p12-master251-ui-scheduler.spec.ts",
  "e2e/vl-14-resume-smooth.spec.ts",
  "e2e/phase13-1-bass-ui.spec.ts",
  "e2e/jazz-progressions.spec.ts",
  "e2e/p12-4-long.spec.ts",
  "e2e/p23-23a-ear-stage.spec.ts",
  "e2e/p16-ear-keyboard.spec.ts",
  "e2e/voicing-loop-v2.spec.ts",
]);

export const EXTENDED_ARCHIVE_SPECS = Object.freeze([
  // Multi-minute sweeps & real-time audio/tempo suites (representative specs stay in core)
  "e2e/p12-chord-dojo.spec.ts",
  "e2e/p23-23b-ear-result.spec.ts",
  "e2e/correction-workspace.spec.ts",
  "e2e/dojo-list-scroll.spec.ts",
  "e2e/dojo-long-hardening.spec.ts",
  "e2e/txt-jazz.spec.ts",

  // Historical milestone & superseded intermediate specs (current behavior guarded in core)
  "e2e/p12-1-dojo-ui.spec.ts",
  "e2e/p12-2-master.spec.ts",
  "e2e/p12-master251-audition.spec.ts",
  "e2e/p12-master251-monitor-progression.spec.ts",
  "e2e/p15-import-check.spec.ts",
  "e2e/p16-ear-records.spec.ts",
  "e2e/p20-dojo-home.spec.ts",
  "e2e/p20-resume-kinds.spec.ts",
  // Kept through the e2e tidy: they now carry the header-name return checks and the current Home/Dojo routes.
  "e2e/p12-4-back.spec.ts",
  "e2e/p22-01-back.spec.ts",
  "e2e/p22-03-home.spec.ts",

  // Superseded intermediate P23 milestone checks (guided-course P23-42+ specs are excluded and remain in core)
  "e2e/p23-08-home-records.spec.ts",
  "e2e/p23-09-home.spec.ts",
  "e2e/p23-09b-home-loop-roll.spec.ts",
  "e2e/p23-25-bass-practice.spec.ts",
  "e2e/p23-27-dojo-home.spec.ts",
]);

const EXTENDED_PREFIX_RE = /^e2e\/(phase5\.|phase11-|p5-26-)/;

const heavySet = new Set(EXTENDED_HEAVY_SPECS);
const archiveSet = new Set(EXTENDED_ARCHIVE_SPECS);
const realtimeAudioSet = new Set(EXTENDED_REALTIME_AUDIO_SPECS);

export function classifyE2eSpec(specPath) {
  if (realtimeAudioSet.has(specPath)) return "extendedRealtimeAudio";
  if (heavySet.has(specPath)) return "extendedHeavy";
  if (archiveSet.has(specPath) || EXTENDED_PREFIX_RE.test(specPath)) return "extendedLight";
  return "core";
}

export function partitionE2eSpecs(allSpecs) {
  const core = [];
  const extendedLight = [];
  const extendedHeavy = [];
  const extendedRealtimeAudio = [];
  for (const spec of [...allSpecs].sort()) {
    const bucket = classifyE2eSpec(spec);
    if (bucket === "extendedRealtimeAudio") extendedRealtimeAudio.push(spec);
    else if (bucket === "extendedHeavy") extendedHeavy.push(spec);
    else if (bucket === "extendedLight") extendedLight.push(spec);
    else core.push(spec);
  }
  return { core, extendedLight, extendedHeavy, extendedRealtimeAudio };
}
