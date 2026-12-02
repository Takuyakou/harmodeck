import type { AnalysisProfile } from "./accuracyFirstSettings";

const storageKey = "loopvault.preAnalysisSourceSelection";
const settingsVersion = 1;

export interface PreAnalysisSourceSelectionSettings {
  enablePreAnalysisSourceSelection: boolean;
  alwaysShowPreAnalysis: boolean;
}

export interface PreAnalysisReviewSession {
  sources: readonly {
    id?: string;
    smfType?: number;
  }[];
  voices: readonly {
    sourceId?: string;
    channel?: number;
    dominantProgram?: number;
    isDrum: boolean;
    autoRole?: string;
    autoRoleConfidenceBucket?: "high" | "medium" | "low";
    autoRoleConfidence: number;
  }[];
  warnings?: readonly unknown[];
}

export const defaultPreAnalysisSourceSelectionSettings:
PreAnalysisSourceSelectionSettings = {
  enablePreAnalysisSourceSelection: true,
  alwaysShowPreAnalysis: false,
};

/**
 * V410-01: the experimental switch is gone from the product. The part selection before analysis is always on,
 * whatever an older build saved (that is what keeps a former rollback safe and reversible). The stored key and its
 * shape stay as they were so an older build can still read what this one writes.
 */
export function getPreAnalysisSourceSelectionSettings():
PreAnalysisSourceSelectionSettings {
  return { ...defaultPreAnalysisSourceSelectionSettings };
}

/**
 * V410-01: only writes the legacy shape now. The reader above pins the value, so a saved rollback can never
 * turn the part selection off again. The function stays because the storage key is part of the documented
 * data contract.
 */
export function setPreAnalysisSourceSelectionSettings(
  settings: PreAnalysisSourceSelectionSettings,
): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(storageKey, JSON.stringify({
    version: settingsVersion,
    enablePreAnalysisSourceSelection:
      settings.enablePreAnalysisSourceSelection,
    alwaysShowPreAnalysis: settings.alwaysShowPreAnalysis,
  }));
}

export function shouldOpenPreAnalysis(
  _profile: AnalysisProfile,
  _settings = getPreAnalysisSourceSelectionSettings(),
  _session?: PreAnalysisReviewSession,
): boolean {
  // V410-01: fixed on. The return value no longer depends on the saved settings or the session.
  return true;
}

export function needsPreAnalysisReview(
  session: PreAnalysisReviewSession,
): boolean {
  const pitchedVoices = session.voices.filter((voice) => !voice.isDrum);
  const typeZeroMultiChannel = session.sources.some((source) => (
    source.smfType === 0
    && source.id !== undefined
    && new Set(session.voices
      .filter((voice) => voice.sourceId === source.id)
      .map((voice) => voice.channel))
      .size > 1
  ));
  return session.sources.length > 1
    || pitchedVoices.length > 1
    || pitchedVoices.some((voice) => (
      voice.dominantProgram !== undefined
      && voice.dominantProgram >= 0
      && voice.dominantProgram <= 23
    ))
    || session.voices.some((voice) => voice.isDrum)
    || pitchedVoices.some((voice) => voice.autoRole === "melody-weak")
    || pitchedVoices.some((voice) => voice.autoRoleConfidenceBucket === "low" || voice.autoRoleConfidence < 0.45)
    || Boolean(session.warnings?.length)
    || typeZeroMultiChannel;
}
