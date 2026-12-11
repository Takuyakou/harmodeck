// V433 U19: the analysis and the save the quick save uses, from arguments only.
import { describe, expect, it } from "vitest";
import { analyzeMidi, createAnalysisSession } from "../../domain/midi";
import { deleteNotes } from "../../domain/correction/edits";
import { wholeSongRange } from "../../domain/correction/sectionSave";
import type { MidiProgressionAnalysis } from "../../domain/types";
import { appCopy } from "../../i18n";
import { analyzeScenario, buildScenarioMidi, p10Scenario } from "../../testing/p10SyntheticCapture";
import { captureAnalysisPlan } from "./useCaptureAnalysis";
import {
  buildCaptureCorrectionModel,
  buildCaptureSaveTitle,
  buildWorkspaceSaveFromAnalysis,
  buildWorkspaceSaveParts,
} from "./workspaceSave";

function analysisOf(id = "plain-8") {
  const { result, sourceData, sourceVoices } = analyzeScenario(p10Scenario(id));
  return {
    result: { ...result, fileName: `${id}.mid`, detectedKey: "C major" } as MidiProgressionAnalysis,
    sourceData,
    sourceVoices,
  };
}

/** What the result screen saves with no range chosen — the path 「曲全体を保存」 takes. */
function resultScreenSave(analysis: ReturnType<typeof analysisOf>) {
  const model = buildCaptureCorrectionModel({
    result: analysis.result,
    sourceData: analysis.sourceData,
    sourceVoices: analysis.sourceVoices,
  });
  expect(model).toBeDefined();
  const range = wholeSongRange(model!);
  expect(range).toBeDefined();
  const parts = buildWorkspaceSaveParts({
    model: model!,
    range: range!,
    timeline: analysis.result.fullTimeline,
    titleFor: (candidate) => buildCaptureSaveTitle(
      candidate,
      analysis.result.fileName,
      analysis.result.detectedKey,
      appCopy.ja,
    ),
  });
  return { model: model!, range: range!, parts };
}

describe("V433 U19 quick save", () => {
  it("builds the same model, candidate, name and bassline the result screen would save", () => {
    const analysis = analysisOf();
    const plan = buildWorkspaceSaveFromAnalysis({ ...analysis, copy: appCopy.ja });
    const screen = resultScreenSave(analysis);

    expect(plan.ok).toBe(true);
    if (!plan.ok || !screen.parts.ok) return;
    expect(plan.range).toEqual(screen.range);
    expect(plan.title).toBe(screen.parts.title);
    expect(plan.title).toBe("plain-8 · 1–8小節");
    expect(plan.ready.candidate).toEqual(screen.parts.ready.candidate);
    expect(plan.ready.original).toEqual(screen.parts.ready.original);
    expect(plan.ready.editable).toEqual(screen.parts.ready.editable);
    expect(plan.ready.userEdited).toBe(screen.parts.ready.userEdited);
    // 「詳しい設定」 opens with the bassline off, so the quick save takes no bassline either.
    expect(plan.sourceBassline).toBeUndefined();
  });

  it("says there is no card when the analysis has no timeline", () => {
    const analysis = analysisOf();
    const empty = {
      ...analysis,
      result: { ...analysis.result, fullTimeline: [], blockCandidates: [], totalBars: 0 },
    };
    expect(buildWorkspaceSaveFromAnalysis({ ...empty, copy: appCopy.ja }))
      .toEqual({ ok: false, kind: "no-cards" });
  });

  it("hands back the save form's own reasons for a card it cannot save", () => {
    const analysis = analysisOf();
    const model = buildCaptureCorrectionModel(analysis)!;
    const card = model.cards[0]!;
    // A card edited down to one sounding note is what the save form refuses.
    const edited = deleteNotes(
      model,
      model.notes.filter((note) => note.cardId === card.id && note.used).slice(1).map((note) => note.id),
    );
    const range = wholeSongRange(edited.model)!;
    const parts = buildWorkspaceSaveParts({
      model: edited.model,
      range,
      timeline: analysis.result.fullTimeline,
      titleFor: () => "one note",
    });
    expect(parts.ok).toBe(false);
    if (parts.ok) return;
    expect(parts.problems[0]?.text).toContain("2音以上にしてください");
  });

  it("makes the same analysis request for 「解析する」 and 「解析して保存」", () => {
    const bytes = buildScenarioMidi(p10Scenario("plain-8"));
    const intake = createAnalysisSession([{ bytes, displayName: "plain-8.mid" }]);
    const session = intake.session!;
    const first = captureAnalysisPlan(session, {});
    const second = captureAnalysisPlan(session, {});
    expect(second.request).toEqual(first.request);
    // The fingerprint the quick save waits for is the one the analysis reports.
    const analyzed = analyzeMidi(first.request.bytes, {
      fileName: first.request.fileName,
      ...first.request.options,
    });
    expect(analyzed.sourceFingerprint).toBe(first.fingerprint);
    expect(first.split).toBeUndefined();
  });
});
