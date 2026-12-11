import type { MidiSongData, Voice, VoiceRole } from "../../domain/midi/types";
import { buildCorrectionModel } from "../../domain/correction/correctionModel";
import type { CorrectionModel } from "../../domain/correction/correctionModel";
import { reviewThresholds } from "../../domain/correction/reviewThresholds";
import {
  buildSaveCandidate,
  type SaveCandidateResult,
  type SaveProblem,
  type SaveRange,
} from "../../domain/correction/saveCandidate";
import { wholeSongRange } from "../../domain/correction/sectionSave";
import { restoreExcludedNotes } from "../../domain/preAnalysisParts/restoreExcluded";
import { restorePartNames } from "../../domain/preAnalysisParts/splitSession";
import type { SourceBasslineSnapshotV1 } from "../../domain/sourceBassline";
import type { ChordTimelineItem, MidiProgressionAnalysis, ProgressionBlockCandidate } from "../../domain/types";
import type { AppCopy } from "../../i18n";
import type { AnalysisSplitState } from "./captureSessionStore";

/**
 * V433 U19: the save path the result screen uses, made callable without drawing the screen.
 * The model, the candidate and the name are built from arguments only — never from the screen's
 * state — so 「解析して保存」 saves exactly what 「曲全体を保存」 would save right after the analysis.
 */

export type SaveReady = Extract<SaveCandidateResult, { ok: true }>;

export interface CaptureCorrectionModelSource {
  readonly result: MidiProgressionAnalysis;
  readonly sourceData: MidiSongData;
  readonly sourceVoices: readonly Voice[];
  readonly roleOverrides?: Readonly<Record<string, VoiceRole>>;
  /** 「線で分ける」 in effect: the notes above a line come back for display (they were not analysed). */
  readonly split?: AnalysisSplitState;
}

/** The result screen's model, from the analysis and its source notes only. */
export function buildCaptureCorrectionModel(
  input: CaptureCorrectionModelSource,
): CorrectionModel | undefined {
  const { result, sourceData, sourceVoices, split } = input;
  if (!result || !sourceData || !sourceVoices) return undefined;
  if (split && split.fingerprint !== undefined && split.fingerprint === result.sourceFingerprint) {
    // A line was used: the notes above it were not analysed. They come back here, unused, as melody.
    const nameOf = (partId: string) => split.names.get(partId);
    const restored = restoreExcludedNotes({
      sourceData,
      ...(input.roleOverrides ? { roleOverrides: input.roleOverrides } : {}),
      excluded: split.excluded,
      nameOf,
      channelOf: (partId) => split.channels.get(partId) ?? 0,
    });
    const named = restorePartNames(sourceVoices, split.map, nameOf);
    const restoredVoices = restored.restoredVoiceIds.length
      ? restored.sourceVoices.map((voice) => named.find((entry) => entry.id === voice.id) ?? voice)
      : named;
    return buildCorrectionModel({
      result,
      sourceData: restored.sourceData,
      sourceVoices: restoredVoices,
      roleOverrides: restored.roleOverrides,
    }, reviewThresholds);
  }
  return buildCorrectionModel({
    result,
    sourceData,
    sourceVoices,
    ...(input.roleOverrides ? { roleOverrides: input.roleOverrides } : {}),
  }, reviewThresholds);
}

export interface WorkspaceSavePartsInput {
  readonly model: CorrectionModel;
  readonly range: SaveRange;
  readonly timeline: readonly ChordTimelineItem[];
  readonly titleFor: (candidate: ProgressionBlockCandidate) => string;
}

/** The candidate and the name a save form makes for a range — the one both save paths use. */
export type WorkspaceSaveParts =
  | { readonly ok: true; readonly ready: SaveReady; readonly title: string }
  | { readonly ok: false; readonly problems: readonly SaveProblem[] };

export function buildWorkspaceSaveParts(input: WorkspaceSavePartsInput): WorkspaceSaveParts {
  const result = buildSaveCandidate(input.model, input.range, input.timeline);
  if (!result.ok) return { ok: false, problems: result.problems };
  return { ok: true, ready: result, title: input.titleFor(result.candidate) };
}

/** The name the save form opens with (P26 C3: the file's `.mid` extension stays off). */
export function buildCaptureSaveTitle(
  candidate: ProgressionBlockCandidate,
  sourceFileName: string | undefined,
  detectedKey: string | undefined,
  copy: AppCopy,
): string {
  const range = copy.capture.barRange(candidate.startBar, candidate.endBar);
  const fileName = sourceFileName?.trim().replace(/\.midi?$/i, "");
  if (fileName) return `${fileName} · ${range}`;

  const key = detectedKey?.trim();
  if (key) return `${key} · ${range}`;

  const summary = candidate.summaryText.trim();
  return summary || copy.capture.savedProgression;
}

export interface WorkspaceSaveFromAnalysisInput {
  readonly result: MidiProgressionAnalysis;
  readonly sourceData: MidiSongData;
  readonly sourceVoices: readonly Voice[];
  readonly roleOverrides?: Readonly<Record<string, VoiceRole>>;
  readonly split?: AnalysisSplitState;
  readonly copy: AppCopy;
  /** The analysis's own timeline unless the caller has a reason to pass one. */
  readonly timeline?: readonly ChordTimelineItem[];
}

export type WorkspaceSaveFromAnalysis =
  | {
    readonly ok: true;
    readonly ready: SaveReady;
    readonly title: string;
    readonly range: SaveRange;
    /** The result screen opens with 「元ベースライン」 off; a quick save keeps that first value. */
    readonly sourceBassline: SourceBasslineSnapshotV1 | undefined;
  }
  | { readonly ok: false; readonly kind: "unavailable" | "no-cards" }
  | { readonly ok: false; readonly kind: "problems"; readonly problems: readonly SaveProblem[] };

/**
 * 「解析して保存」: the same model, whole-song range, candidate and name the result screen saves
 * when no range is chosen — from the analysis alone, before the screen exists.
 */
export function buildWorkspaceSaveFromAnalysis(
  input: WorkspaceSaveFromAnalysisInput,
): WorkspaceSaveFromAnalysis {
  const model = buildCaptureCorrectionModel({
    result: input.result,
    sourceData: input.sourceData,
    sourceVoices: input.sourceVoices,
    ...(input.roleOverrides ? { roleOverrides: input.roleOverrides } : {}),
    ...(input.split ? { split: input.split } : {}),
  });
  if (!model) return { ok: false, kind: "unavailable" };
  const range = wholeSongRange(model);
  // The result screen shows 「保存できるカードがありません」 in this case (NoSaveRange).
  if (!range || model.cards.length === 0) return { ok: false, kind: "no-cards" };
  const parts = buildWorkspaceSaveParts({
    model,
    range,
    timeline: input.timeline ?? input.result.fullTimeline,
    titleFor: (candidate) => buildCaptureSaveTitle(
      candidate,
      input.result.fileName,
      input.result.detectedKey,
      input.copy,
    ),
  });
  if (!parts.ok) return { ok: false, kind: "problems", problems: parts.problems };
  const title = parts.title.trim();
  // The save form refuses an empty name; the screen opens there with the same reason.
  if (!title) {
    return { ok: false, kind: "problems", problems: [{ cardId: "", text: "名前を入れると保存できます" }] };
  }
  return { ok: true, ready: parts.ready, title, range, sourceBassline: undefined };
}
