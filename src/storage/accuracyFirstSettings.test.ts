// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  defaultAccuracyFirstFeatureFlags,
  getAccuracyFirstFeatureFlags,
  getAnalysisProfileAnalyzeOptions,
  getAnalysisProfileSettings,
  setAccuracyFirstFeatureFlags,
  setAnalysisProfile,
} from "./accuracyFirstSettings";

describe("analysis profile settings", () => {
  beforeEach(() => localStorage.clear());

  it("uses Stable by default with R2 and Candidate Union off", () => {
    expect(getAnalysisProfileSettings()).toEqual({
      profile: "stable",
      analyzerMode: "phase4-v1",
      flags: defaultAccuracyFirstFeatureFlags,
    });
    expect(defaultAccuracyFirstFeatureFlags).toEqual({
      bassCompanionCandidates: true,
      melodyContaminationFilter: false,
      enableObservedFlatNineDominantCandidate: true,
      enableAccuracyCandidateUnion: false,
    });
  });

  it("keeps Stable after an older build switched to Accuracy First", () => {
    // V410-01: the experiment panel is gone; a former opt-in must not survive the upgrade.
    setAnalysisProfile("accuracy-first");
    expect(getAnalysisProfileSettings()).toEqual({
      profile: "stable",
      analyzerMode: "phase4-v1",
      flags: defaultAccuracyFirstFeatureFlags,
    });
    expect(getAccuracyFirstFeatureFlags()).toEqual(defaultAccuracyFirstFeatureFlags);
    expect(getAnalysisProfileAnalyzeOptions()).toEqual({
      mode: "phase4-v1",
      accuracyFirst: defaultAccuracyFirstFeatureFlags,
    });
  });

  it("ignores rollback flags saved by an older build", () => {
    setAnalysisProfile("accuracy-first");
    setAccuracyFirstFeatureFlags({
      bassCompanionCandidates: true,
      melodyContaminationFilter: false,
      enableObservedFlatNineDominantCandidate: false,
      enableAccuracyCandidateUnion: false,
    });
    expect(getAccuracyFirstFeatureFlags()).toEqual(defaultAccuracyFirstFeatureFlags);

    setAnalysisProfile("stable");
    setAccuracyFirstFeatureFlags({
      bassCompanionCandidates: false,
      melodyContaminationFilter: true,
      enableObservedFlatNineDominantCandidate: true,
      enableAccuracyCandidateUnion: true,
    });
    expect(getAccuracyFirstFeatureFlags()).toEqual(defaultAccuracyFirstFeatureFlags);
  });

  it("adopts Stable from the legacy accuracy-first payload and old E1 key saved", () => {
    localStorage.setItem("loopvault.accuracyFirstFeatures", JSON.stringify({
      bassCompanionCandidates: true,
      melodyContaminationFilter: false,
      observedFlatNineDominantCandidate: false,
      enableAccuracyCandidateUnion: false,
    }));
    expect(getAnalysisProfileSettings()).toEqual({
      profile: "stable",
      analyzerMode: "phase4-v1",
      flags: defaultAccuracyFirstFeatureFlags,
    });
  });

  it("falls back safely when local data is invalid", () => {
    localStorage.setItem("loopvault.accuracyFirstFeatures", "{broken");
    expect(getAccuracyFirstFeatureFlags()).toEqual(defaultAccuracyFirstFeatureFlags);
  });
});
