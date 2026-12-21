import { createStore, type StoreApi } from "zustand/vanilla";
import { explicitSlashLabel } from "../domain/explicitSlashLabel";
import {
  assertVaultCandidateSerializedBudget,
  createEmptyVault,
  vaultCanonicalSerializedByteLength,
  VaultRepositoryError,
  type VaultBackup,
  type VaultImportMode,
  type VaultRepository,
} from "../domain/repository";
import { MAX_EXTERNAL_VAULT_BYTES } from "../security/intakeBudgets";
import { appCopy } from "../i18n";
import {
  analyzeMidi,
  annotateVoiceRolesV2,
  beatsPerBar,
  buildVoices,
  candidateEventsAsTimeline,
  normalizeNotes,
  parseMidi,
} from "../domain/midi";
import {
  confirmedTextProgressionKeyState,
  TEXT_PROGRESSION_ANALYZER_VERSION,
  TEXT_PROGRESSION_BEATS_PER_BAR,
  TEXT_PROGRESSION_MAX_BARS,
  TEXT_PROGRESSION_MAX_TOKENS,
} from "../domain/textProgression";
import { isTextProgressionStyleSnapshot } from "../domain/textProgressionVoicing";
import { basicNotesValid, TEXT_HAND_EXTRACTOR_VERSION } from "../domain/textCardSound";
import { SAMPLE_PROGRESSION_TAG, SAMPLE_PROGRESSIONS, buildSampleProgression } from "../domain/sampleProgressions";
import { editProgressionMemo, splitProgressionMemo } from "../domain/progressionWorkspace/progressionWorkspace";
import { parseExtendedTextChordLabel } from "../domain/extendedTextProgression";
import { asExtendedTextResult, parseUnifiedText } from "../domain/textUnified";
import { EXTENDED_TEXT_LIMITS } from "../domain/extendedTextBudgets";
import { buildSavedTextSource, type SavedTextSourceV1 } from "../domain/textSource";
import { textAttackPlacements } from "../domain/textAttackSplits";
import { parseChordLabel, parseTextChordLabel } from "../domain/chords";
import { attachSourceVoicing, attachSourceVoicings, isUsablePracticeVoicing, isValidVoicingSnapshot, voicingCompatibility, type SourceVoicingCache } from "../domain/voicing";
import {
  MAX_PERSISTED_CHORD_ALTERNATIVES,
  savedTextSourceSchema,
  type QuarantinedRecord,
} from "../domain/schema";
import { sourceBasslineSnapshotSchema, type SourceBasslineSnapshotV1 } from "../domain/sourceBassline";
import { screenToSource, type BeatRange } from "../domain/correction/barMap";
import type {
  ChordTimelineItem,
  MidiProgressionAnalysis,
  ProgressionBlockCandidate,
  SavedProgressionBlock,
  SongIdea,
  Status,
  VaultFile,
  VaultFolder,
} from "../domain/types";
import { normalizeVaultOrder, placeAtGroupEnd, placeInVaultOrder, type VaultOrderKey } from "../domain/vaultOrder";
import type { AnalyzeMidiOptions, MidiSongData, Voice } from "../domain/midi/types";
import {
  ideaAnchor,
  progressionBlockAnchor,
  removeUndoSnapshot,
  resolveUndoSnapshotIndex,
  type PendingIdeaDeletion,
  type PendingProgressionBlockDeletion,
} from "../domain/undoDeletion";

/** Fixed recovery failure shared by the store and its inline presentation. */
export const SIZE_RECOVERY_SAVE_FAILURE_MESSAGE =
  "Deckを縮小保存できませんでした。元の読み取り専用データは変更されていません。";

/** Public autosave notice: filesystem details may contain private local paths. */
export const VAULT_AUTOSAVE_FAILURE_MESSAGE =
  "保存できませんでした。変更は画面に残っています。保存先を確認してください。";

export type LoadStatus =
  | "idle"
  | "loading"
  | "ready"
  | "recovery"
  | "readonly"
  | "error";

export interface RecoveryState {
  kind: "corrupt-json" | "migration-recovery";
  message: string;
  corruptPath?: string;
  backups: VaultBackup[];
}

export interface ReadonlyState {
  kind: "future-version";
  message: string;
  fileVersion?: number;
}

export type AnalysisStatus = "idle" | "analyzing" | "done" | "error";

export interface AnalysisState {
  status: AnalysisStatus;
  result?: MidiProgressionAnalysis;
  error?: string;
  sourceData?: MidiSongData;
  sourceVoices?: Voice[];
}

export interface SongIdeaDraft {
  title: string;
  status?: Status;
  bpm?: number;
  key?: string;
  genre?: string;
  moods?: string[];
  chordMemo?: string;
  nextAction?: string;
  progressionBlock?: SavedProgressionBlock | ProgressionBlockCandidate;
  progressionAnalysis?: MidiProgressionAnalysis;
  progressionMetadata?: ProgressionSaveMetadata;
}

/**
 * Text Progression Entry save data. It is intentionally distinct from MIDI
 * analysis drafts: there is no source, analyzer result, asset, path, filename,
 * fingerprint, or candidate-origin field to accidentally persist.
 */
export interface TextProgressionIdeaDraft {
  title: string;
  nextAction?: string;
  chords: readonly ChordTimelineItem[];
  summaryText: string;
  userEdited?: boolean;
  userVerified?: boolean;
  /** Present only when explicitly supplied and valid. */
  bpm?: number;
  /** Present only when explicitly confirmed by the Text Progression UI. */
  confirmedKey?: string;
  /**
   * P23-33: the effective key for display and save (manual, inherited or automatically inferred in
   * this import session). It never replaces `confirmedKey` for the original-text validation.
   */
  resolvedKey?: string;
  /** Transient exact score extent, persisted through existing source beat bounds. */
  scoreLengthBeats?: number;
  /** Extended text's explicit n/4 grid; legacy text remains 4/4. */
  beatsPerBar?: number;
  /** Exact extended source and structurally validated attack intent. */
  textSource?: SavedTextSourceV1;
}
/**
 * A saved block's memo: the analyzer's warning ids joined by "; ", then (P10.3 §4) a note
 * such as the section it was saved from. Undefined when there is nothing to keep.
 */
export function savedBlockMemo(warnings: readonly string[], note?: string): string | undefined {
  const parts = [...warnings, ...(note?.trim() ? [note.trim()] : [])];
  return parts.length ? parts.join("; ") : undefined;
}

export interface ProgressionSaveMetadata {
  sourcePath?: string;
  userEdited?: boolean;
  userVerified?: boolean;
  /** Strict detached asset only; transient Voice/source identity must not cross this boundary. */
  sourceBassline?: SourceBasslineSnapshotV1;
  /** Transient UI confirmation, invoked only when the aggregate fits after omitting this snapshot. */
  confirmSourceBasslineOmission?: () => boolean;
  /** Transient localized rejection announcer; never persisted. */
  onPersistenceError?: (message: string) => void;
  /** P10.3 §4: words added to the saved block's memo after the analyzer's warnings (the section it was saved from). */
  memoNote?: string;
  /** P17-02: the source spans cut out of the capture (empty/absent when nothing was cut). */
  removedBars?: readonly BeatRange[];
}

export type CaptureIdeaCommitResult =
  | { ok: true; ideaId: string; blockId: string }
  | { ok: false; reason: "invalid" | "blocked" | "busy" | "persistence"; message: string };

export type ProgressionOverwriteResult =
  | { ok: true; block: SavedProgressionBlock }
  | { ok: false; message: string };

export type VaultMutationResult = boolean | "pending";

/** V433 U20: one idea the batch save made, with the time it was made (the undo's "was it changed?" test). */
export interface TextBatchSavedIdea {
  readonly id: string;
  readonly updatedAt: string;
}

/** V433 U20: what a batch save added, so the toast's 「取り消す」 can take exactly those ideas back. */
export interface TextBatchSaveResult {
  readonly ids: readonly string[];
  readonly ideas: readonly TextBatchSavedIdea[];
  /** The same `createdAt` every idea in the batch shares. */
  readonly createdAt: string;
}

export interface VaultStoreState {
  ideas: SongIdea[];
  /** P26 C5 R18: the one-level folders the list draws above 未分類. */
  folders: VaultFolder[];
  settings: VaultFile["settings"];
  analysis: AnalysisState;
  loadStatus: LoadStatus;
  quarantine: QuarantinedRecord[];
  /** Valid legacy v1 above 16 MiB; only a compliant delete/shrink may write. */
  sizeRecovery?: boolean;
  recovery?: RecoveryState;
  readonly?: ReadonlyState;
  unsaved: boolean;
  saving: boolean;
  lastSavedAt?: string;
  backups: VaultBackup[];
  vaultEpoch: number;
  error?: string;
  initialize: () => Promise<void>;
  createIdeaFromDraft: (draft: SongIdeaDraft) => string | undefined;
  /** Explicit Capture leave only: the caller owns a fresh UUID and reuses it on rejection. */
  commitCaptureIdea: (draft: SongIdeaDraft, attemptId: string) => Promise<CaptureIdeaCommitResult>;
  createIdeaFromTextProgression: (draft: TextProgressionIdeaDraft) => string | undefined;
  /**
   * V433 U20: N progressions read from one text batch, added in one Deck change. Nothing is added when
   * any draft is refused or the whole Deck would pass its budget.
   */
  createIdeasFromTextProgressions: (
    drafts: readonly TextProgressionIdeaDraft[],
    options?: { readonly folderId?: string },
  ) => TextBatchSaveResult | undefined;
  /** V433 U20: 「取り消す」 — the batch's ideas nobody changed since the save, in one Deck change. */
  removeTextBatchIdeas: (saved: readonly TextBatchSavedIdea[]) => { readonly removed: number; readonly kept: number };
  /**
   * V433 U20: a light estimate for the batch screen's warning — how many ideas of about `bytesEach`
   * still fit in the Deck's 16 MiB. The gate itself stays `applyVaultChange`'s own check.
   */
  textBatchRoom: (bytesEach: number, count: number) => { readonly over: boolean; readonly maxIdeas: number };
  updateIdea: (id: string, changes: Partial<SongIdea>) => VaultMutationResult;
  appendTextProgressionToIdea: (ideaId: string, draft: TextProgressionIdeaDraft) => boolean;
  /** P24-03: the three sample progressions of the empty-Vault guide. Returns how many were added. */
  addSampleProgressions: () => number;
  deleteIdea: (deletion: PendingIdeaDeletion) => VaultMutationResult;
  appendBlockToIdea: (
    ideaId: string,
    block: SavedProgressionBlock | ProgressionBlockCandidate,
    analysis?: MidiProgressionAnalysis,
    metadata?: ProgressionSaveMetadata,
  ) => boolean;
  updateProgressionBlock: (
    ideaId: string,
    blockId: string,
    changes: Partial<SavedProgressionBlock>,
  ) => VaultMutationResult;
  /** Explicit editor overwrite only: do not acknowledge or publish until the file actually commits. */
  commitProgressionOverwrite: (
    ideaId: string,
    blockId: string,
    base: SavedProgressionBlock,
    changes: Partial<SavedProgressionBlock>,
  ) => Promise<ProgressionOverwriteResult>;
  /** P26 C5 R18: one-level folders. Empty/duplicate names are refused; a delete returns its blocks to 未分類. */
  createFolder: (name: string) => { ok: true; id: string } | { ok: false; reason: "empty" | "duplicate" | "readonly" };
  renameFolder: (id: string, name: string) => { ok: true } | { ok: false; reason: "empty" | "duplicate" | "missing" | "readonly" };
  deleteFolder: (id: string) => VaultMutationResult;
  moveProgressionToFolder: (ideaId: string, blockId: string, folderId: string | undefined) => VaultMutationResult;
  /** P26 C8: 自分で並べた順 — put a progression just before / after another one. */
  placeProgression: (ideaId: string, blockId: string, anchor: VaultOrderKey, edge: "before" | "after") => VaultMutationResult;
  duplicateProgressionBlock: (
    ideaId: string,
    blockId: string,
    draft?: SavedProgressionBlock,
  ) => string | undefined;
  removeProgressionBlock: (
    deletion: PendingProgressionBlockDeletion,
  ) => VaultMutationResult;
  analyzeMidiBytes: (
    bytes: Uint8Array,
    options?: AnalyzeMidiOptions,
  ) => MidiProgressionAnalysis | undefined;
  clearAnalysis: () => void;
  setShowRomanNumerals?: (show: boolean) => void;
  refreshBackups: () => Promise<void>;
  exportVault: (path: string) => Promise<boolean>;
  importVault: (path: string, mode: VaultImportMode) => Promise<boolean>;
  restoreBackup: (backupName: string, options?: { failureOwner: "settings-dialog" }) => Promise<boolean>;
  flush: () => Promise<void>;
}

export interface CreateVaultStoreOptions {
  repository: VaultRepository;
  debounceMs?: number;
  now?: () => Date;
  idFactory?: () => string;
}

export function createVaultStore(
  options: CreateVaultStoreOptions,
): StoreApi<VaultStoreState> {
  const debounceMs = options.debounceMs ?? 500;
  const now = options.now ?? (() => new Date());
  const idFactory = options.idFactory ?? (() => crypto.randomUUID());
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let changeRevision = 0;
  let savedRevision = 0;
  let vaultGeneration = 0;
  let activeFlush: { generation: number; promise: Promise<void> } | undefined;
  let editorOverwriteInProgress = false;
  let stagedEditorOverwrite: {
    ideaId: string; blockId: string; changes: Partial<SavedProgressionBlock>; updatedAt: string;
  } | undefined;
  const getBlock = (vault: VaultFile, ideaId: string, blockId: string) =>
    vault.ideas.find((idea) => idea.id === ideaId)?.progressionBlocks?.find((block) => block.id === blockId);
  // Vault payloads are JSON. Key ordering after a deserialize is not an edit.
  const canonicalField = (value: unknown) => JSON.stringify(value, (_key, item: unknown) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right)));
  });
  const sameField = (a: unknown, b: unknown) => Object.is(a, b) || canonicalField(a) === canonicalField(b);
  const mergeEditorPatch = (vault: VaultFile, patch: NonNullable<typeof stagedEditorOverwrite>): VaultFile => ({
    ...vault,
    ideas: vault.ideas.map((idea) => idea.id !== patch.ideaId ? idea : {
      ...idea,
      updatedAt: idea.updatedAt > patch.updatedAt ? idea.updatedAt : patch.updatedAt,
      progressionBlocks: (idea.progressionBlocks ?? []).map((block) => block.id !== patch.blockId ? block : {
        ...block, ...patch.changes, id: block.id, updatedAt: patch.updatedAt,
      }),
    }),
  });
  let activeRecoveryCommit: Promise<void> | undefined;
  let captureAttemptInProgress = false;
  // While saving the staged snapshot, ordinary edits must leave enough room for it.
  // The staged row never enters the normal optimistic store or its retry queue.
  let stagedCaptureIdea: SongIdea | undefined;
  // review #34: initialize / import / restore run one after another, so two of them never
  // share the temp file or let the screen show one result while the disk holds the other.
  let vaultOperation: Promise<unknown> = Promise.resolve();
  function serialVaultOperation<T>(run: () => Promise<T>): Promise<T> {
    const next = vaultOperation.then(run, run);
    vaultOperation = next.catch(() => undefined);
    return next;
  }

  const store = createStore<VaultStoreState>((set, get) => {
    function clearSaveTimer() {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
      }
    }

    function scheduleSave() {
      clearSaveTimer();
      saveTimer = setTimeout(() => {
        void get().flush();
      }, debounceMs);
    }

    function setVault(vault: VaultFile, quarantine: QuarantinedRecord[] = [], sizeRecovery = false) {
      clearSaveTimer();
      vaultGeneration += 1;
      changeRevision = 0;
      savedRevision = 0;
      set({
        ideas: normalizeVaultOrder(vault.ideas),
        folders: vault.folders,
        settings: vault.settings,
        quarantine,
        sizeRecovery,
        loadStatus: "ready",
        unsaved: false,
        saving: false,
        lastSavedAt: undefined,
        vaultEpoch: get().vaultEpoch + 1,
        error: undefined,
        recovery: undefined,
        readonly: undefined,
      });
    }

    function materializeIdea(draft: SongIdeaDraft, trimmedTitle: string, id: string): SongIdea {
      const createdAt = now().toISOString();
      const status = draft.status ?? "idea";
      const sourceAssetId = draft.progressionMetadata?.sourcePath
        ? idFactory()
        : draft.progressionAnalysis?.sourceAssetId;
      const progressionAnalysis = sourceAssetId
        ? { ...draft.progressionAnalysis, sourceAssetId } as MidiProgressionAnalysis
        : draft.progressionAnalysis;
      const progressionBlock = draft.progressionBlock
        ? toSavedProgressionBlock(draft.progressionBlock, progressionAnalysis, {
            idFactory,
            now,
            ...voicingSourceContext(get().analysis, draft.progressionAnalysis),
          }, draft.progressionMetadata)
        : undefined;
      // P23-33: when the analysis had no key, the key resolved at the save boundary is the block's key
      // too, so the display and the save agree. An analysis-detected key is never replaced.
      const draftKeyState = draft.key === undefined ? undefined : confirmedTextProgressionKeyState(draft.key);
      const keyedBlock = progressionBlock !== undefined && progressionBlock.detectedKey === undefined
        && draftKeyState?.kind === "confirmed"
        ? { ...progressionBlock, detectedKey: draftKeyState.key }
        : progressionBlock;
      return {
        id,
        title: trimmedTitle.slice(0, 80),
        ...(draft.bpm && progressionAnalysis?.tempoDiagnostics?.provenance !== "SMF_DEFAULT"
          ? { bpm: draft.bpm } : {}),
        ...(draft.key ? { key: draft.key } : {}),
        ...(draft.genre ? { genre: draft.genre } : {}),
        moods: draft.moods ?? [],
        status,
        nextAction: { text: draft.nextAction ?? "", updatedAt: createdAt },
        chordMemo: draft.chordMemo ?? "",
        references: [],
        assets: draft.progressionMetadata?.sourcePath && sourceAssetId
          ? [{ id: sourceAssetId, type: "midi", path: draft.progressionMetadata.sourcePath }]
          : [],
        progressionBlocks: keyedBlock ? [keyedBlock] : [],
        statusHistory: [{ status, at: createdAt }],
        createdAt,
        updatedAt: createdAt,
      };
    }

    type CaptureCommitFailure = Extract<CaptureIdeaCommitResult, { ok: false }>;
    const captureFailure = (reason: CaptureCommitFailure["reason"], message: string): CaptureCommitFailure =>
      ({ ok: false, reason, message });
    const captureBusy = () => captureFailure("busy", "Deckの保存処理中です。完了後にもう一度お試しください。");

    function prepareBudgetedVault(
      vault: VaultFile,
      validate: (candidate: VaultFile) => void,
      sourceBasslineFallback?: { omit: (candidate: VaultFile) => VaultFile; confirm: () => boolean },
    ): { ok: true; vault: VaultFile } | { ok: false; message: string; notify: boolean } {
      const budgetError = (error: unknown) => error instanceof VaultRepositoryError && error.kind === "vault-too-large"
        ? vaultBudgetMessage()
        : error instanceof Error ? error.message : vaultBudgetMessage();
      try {
        validate(vault);
        return { ok: true, vault };
      } catch (error) {
        if (!(error instanceof VaultRepositoryError) || error.kind !== "vault-too-large" || !sourceBasslineFallback) {
          return { ok: false, message: budgetError(error), notify: true };
        }
        const withoutSourceBassline = sourceBasslineFallback.omit(vault);
        try {
          validate(withoutSourceBassline);
        } catch {
          return { ok: false, message: vaultBudgetMessage(), notify: true };
        }
        if (!sourceBasslineFallback.confirm()) {
          return { ok: false, message: "元ベースラインを外した保存はキャンセルされました。", notify: false };
        }
        return { ok: true, vault: withoutSourceBassline };
      }
    }

    function applyVaultChange(
      mutator: (vault: VaultFile) => VaultFile,
      allowSizeRecoveryShrink?: false,
      sourceBasslineFallback?: {
        omit: (vault: VaultFile) => VaultFile;
        confirm: () => boolean;
      },
      onPersistenceError?: (message: string) => void,
    ): boolean;
    function applyVaultChange(
      mutator: (vault: VaultFile) => VaultFile,
      allowSizeRecoveryShrink: true,
      sourceBasslineFallback?: undefined,
      onPersistenceError?: (message: string) => void,
    ): VaultMutationResult;    function applyVaultChange(
      mutator: (vault: VaultFile) => VaultFile,
      allowSizeRecoveryShrink = false,
      sourceBasslineFallback?: {
        omit: (vault: VaultFile) => VaultFile;
        confirm: () => boolean;
      },
      onPersistenceError?: (message: string) => void,
    ) {
      const state = get();
      if (state.loadStatus !== "ready") return false;
      if (state.quarantine.length > 0) {
        set({ error: quarantineReadonlyMessage("mutation") });
        return false;
      }
      if (state.sizeRecovery && activeRecoveryCommit) {
        set({ error: sizeRecoveryMessage("saving") });
        return false;
      }
      if (state.sizeRecovery && !allowSizeRecoveryShrink) {
        set({ error: sizeRecoveryMessage("readonly") });
        return false;
      }

      const check = prepareBudgetedVault(
        mutator(currentVault(state)),
        (candidate) => {
          const staged = stagedCaptureIdea;
          if (staged && candidate.ideas.some((idea) => idea.id === staged.id)) {
            throw new Error(captureBusy().message);
          }
          const withCapture = staged ? { ...candidate, ideas: [...candidate.ideas, staged] } : candidate;
          const patch = stagedEditorOverwrite;
          if (patch) {
            const before = getBlock(currentVault(state), patch.ideaId, patch.blockId);
            const after = getBlock(candidate, patch.ideaId, patch.blockId);
            if (!before || !after || Object.keys(patch.changes).some((key) => {
              const field = key as keyof SavedProgressionBlock;
              return !sameField(before[field], after[field]);
            })) {
              throw new Error("この進行を保存しています。完了してから、もう一度お試しください。");
            }
          }
          assertVaultCandidateSerializedBudget(withCapture);
          if (patch) assertVaultCandidateSerializedBudget(mergeEditorPatch(withCapture, patch));
        },
        sourceBasslineFallback,
      );
      if (!check.ok) {
        set({ error: check.message });
        if (check.notify) onPersistenceError?.(check.message);
        return false;
      }
      const { vault } = check;
      if (state.sizeRecovery) {
        const generation = vaultGeneration;
        set({ saving: true, error: undefined });
        const commit = (async () => {
          try {
            await options.repository.save(vault);
            if (generation !== vaultGeneration) return;
            vaultGeneration += 1;
            changeRevision = 0;
            savedRevision = 0;
            set({
              ideas: vault.ideas,
              folders: vault.folders,
              settings: vault.settings,
              sizeRecovery: false,
              unsaved: false,
              saving: false,
              lastSavedAt: now().toISOString(),
              vaultEpoch: get().vaultEpoch + 1,
              error: undefined,
            });
          } catch {
            if (generation !== vaultGeneration) return;
            set({
              saving: false,
              error: SIZE_RECOVERY_SAVE_FAILURE_MESSAGE,
            });
          }
        })();
        activeRecoveryCommit = commit;
        void commit.finally(() => {
          if (activeRecoveryCommit === commit) activeRecoveryCommit = undefined;
        });
        return "pending" as const;
      }
      changeRevision += 1;
      set({
        ideas: vault.ideas,
        folders: vault.folders,
        settings: vault.settings,
        unsaved: true,
        error: undefined,
      });
      scheduleSave();
      return true;
    }

    return {
      ...initialState(),

      initialize() { return serialVaultOperation(async () => {
        clearSaveTimer();
        if (activeRecoveryCommit) await activeRecoveryCommit;
        if (activeFlush) await activeFlush.promise;
        set({
          loadStatus: "loading",
          error: undefined,
          recovery: undefined,
          readonly: undefined,
        });

        try {
          const result = await options.repository.load();
          setVault(result.vault, result.quarantine, result.sizeRecovery ?? false);
          void get().refreshBackups();
        } catch (error) {
          if (
            error instanceof VaultRepositoryError &&
            (error.kind === "invalid-json" || error.kind === "migration-recovery")
          ) {
            set({
              loadStatus: "recovery",
              recovery: {
                kind: error.kind === "migration-recovery" ? "migration-recovery" : "corrupt-json",
                message: error.message,
                corruptPath: corruptPathFromDetails(error.details),
                backups: await safeListBackups(options.repository),
              },
              unsaved: false,
              saving: false,
              error: undefined,
            });
            return;
          }

          if (
            error instanceof VaultRepositoryError &&
            error.kind === "future-version"
          ) {
            set({
              loadStatus: "readonly",
              readonly: {
                kind: "future-version",
                message: error.message,
                fileVersion: futureVersionFromDetails(error.details),
              },
              unsaved: false,
              saving: false,
              error: undefined,
            });
            return;
          }

          set({
            loadStatus: "error",
            error: errorText(error, "Deckを読み込めませんでした。"),
          });
        }
      }); },

      createIdeaFromDraft(draft) {
        const trimmedTitle = draft.title.trim();
        if (!trimmedTitle) {
          return undefined;
        }

        const id = idFactory();
        const idea = materializeIdea(draft, trimmedTitle, id);
        const progressionBlock = idea.progressionBlocks?.[0];

        const applied = applyVaultChange(
          (vault) => ({
            ...vault,
            ideas: [...vault.ideas, idea],
          }),
          false,
          progressionBlock?.sourceBassline && draft.progressionMetadata?.confirmSourceBasslineOmission
            ? {
                omit: (vault) => omitSourceBasslineFromBlock(vault, id, progressionBlock.id),
                confirm: draft.progressionMetadata.confirmSourceBasslineOmission,
              }
            : undefined,
          draft.progressionMetadata?.onPersistenceError,
        );
        return applied ? id : undefined;
      },

      async commitCaptureIdea(draft, attemptId) {
        const title = draft.title.trim();
        if (!title || !draft.progressionBlock || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) {
          return captureFailure("invalid", "保存する進行の名前または範囲を確認してください。");
        }
        if (captureAttemptInProgress) return captureBusy();
        captureAttemptInProgress = true;
        const expectedGeneration = vaultGeneration;
        try {
          return await serialVaultOperation(async () => {
            // Do not write a second temp file while a normal debounce write is still in flight.
            const previous = activeFlush;
            if (previous) await previous.promise;
            if (activeFlush && activeFlush !== previous) return captureBusy();
            const state = get();
            if (expectedGeneration !== vaultGeneration || state.loadStatus !== "ready") {
              return captureFailure("blocked", "Deckの状態が変わりました。保存範囲を確認してから、もう一度お試しください。");
            }
            if (state.quarantine.length) return captureFailure("blocked", quarantineReadonlyMessage("mutation"));
            if (state.sizeRecovery) return captureFailure("blocked", sizeRecoveryMessage("readonly"));
            if (state.ideas.some((idea) => idea.id === attemptId)) {
              return captureFailure("invalid", "この保存はすでに反映されています。");
            }
            const idea = materializeIdea(draft, title, attemptId);
            const block = idea.progressionBlocks?.[0];
            if (!block) return captureFailure("invalid", "保存できる進行がありません。");
            const current = currentVault(state);
            const check = prepareBudgetedVault(
              { ...current, ideas: [...current.ideas, idea] },
              assertVaultCandidateSerializedBudget,
              block.sourceBassline && draft.progressionMetadata?.confirmSourceBasslineOmission
                ? {
                    omit: (vault) => omitSourceBasslineFromBlock(vault, attemptId, block.id),
                    confirm: draft.progressionMetadata.confirmSourceBasslineOmission,
                  }
                : undefined,
            );
            if (!check.ok) return captureFailure("invalid", check.message);
            const committedIdea = check.vault.ideas[check.vault.ideas.length - 1]!;
            const revisionToSave = changeRevision;
            clearSaveTimer();
            stagedCaptureIdea = committedIdea;
            // Share the normal flush barrier, not its error-swallowing result or retry queue.
            // Install it before notifying subscribers to avoid a re-entrant second write.
            const write = Promise.resolve().then(async (): Promise<CaptureIdeaCommitResult> => {
              try {
                await options.repository.save(check.vault);
              } catch (error) {
                const message = errorText(error, "Deckを保存できませんでした。");
                stagedCaptureIdea = undefined;
                // No optimistic Capture row was published. Its owning form shows this reply;
                // the shared error field is reserved for ordinary/background saves.
                set({ saving: false });
                return captureFailure("persistence", message);
              }
              stagedCaptureIdea = undefined;
              savedRevision = Math.max(savedRevision, revisionToSave);
              set((latest) => ({
                ideas: [...latest.ideas, committedIdea],
                unsaved: changeRevision > savedRevision,
                saving: false,
                lastSavedAt: now().toISOString(),
              }));
              return { ok: true, ideaId: attemptId, blockId: block.id };
            });
            const active = { generation: expectedGeneration, promise: write.then(() => undefined) };
            activeFlush = active;
            set({ saving: true, error: undefined });
            try {
              return await write;
            } finally {
              if (activeFlush === active) activeFlush = undefined;
              // Only independent optimistic edits are eligible for ordinary background persistence.
              if (changeRevision > savedRevision) scheduleSave();
            }
          });
        } catch (error) {
          return captureFailure("persistence", errorText(error, "Deckを保存できませんでした。"));
        } finally {
          captureAttemptInProgress = false;
        }
      },

      createIdeaFromTextProgression(draft) {
        const normalized = normalizeTextProgressionIdeaDraft(draft);
        if (!normalized) return undefined;
        const ideaBpm = ideaBpmFromTextProgression(normalized.bpm);
        const createdAt = now().toISOString();
        const id = idFactory();
        const block = createSavedTextProgressionBlock(normalized, { idFactory, createdAt });
        const idea: SongIdea = {
          id,
          title: normalized.title,
          ...(ideaBpm === undefined ? {} : { bpm: ideaBpm }),
          ...(normalized.resolvedKey === undefined && normalized.confirmedKey === undefined
            ? {}
            : { key: normalized.resolvedKey ?? normalized.confirmedKey }),
          moods: [],
          status: "idea",
          nextAction: { text: normalized.nextAction, updatedAt: createdAt },
          chordMemo: normalized.summaryText,
          references: [],
          assets: [],
          progressionBlocks: [block],
          statusHistory: [{ status: "idea", at: createdAt }],
          createdAt,
          updatedAt: createdAt,
        };
        const applied = applyVaultChange((vault) => ({
          ...vault,
          ideas: [...vault.ideas, idea],
        }));
        return applied ? id : undefined;
      },

      createIdeasFromTextProgressions(drafts, options) {
        if (drafts.length === 0) return undefined;
        // All or nothing: one refused draft means the person fixes that block before any of them lands.
        const normalized = drafts.map((draft) => normalizeTextProgressionIdeaDraft(draft));
        if (normalized.some((draft) => draft === undefined)) return undefined;
        const createdAt = now().toISOString();
        const requestedFolder = options?.folderId;
        const folderId = requestedFolder !== undefined && get().folders.some((folder) => folder.id === requestedFolder)
          ? requestedFolder
          : undefined;
        const ideas: SongIdea[] = [];
        const blockIds: string[] = [];
        for (const draft of normalized) {
          if (draft === undefined) return undefined;
          const id = idFactory();
          const block = createSavedTextProgressionBlock(draft, { idFactory, createdAt });
          const ideaBpm = ideaBpmFromTextProgression(draft.bpm);
          blockIds.push(block.id);
          ideas.push({
            id,
            title: draft.title,
            ...(ideaBpm === undefined ? {} : { bpm: ideaBpm }),
            ...(draft.resolvedKey === undefined && draft.confirmedKey === undefined
              ? {}
              : { key: draft.resolvedKey ?? draft.confirmedKey }),
            moods: [],
            status: "idea",
            nextAction: { text: draft.nextAction, updatedAt: createdAt },
            chordMemo: draft.summaryText,
            references: [],
            assets: [],
            progressionBlocks: [folderId === undefined ? block : { ...block, folderId }],
            statusHistory: [{ status: "idea", at: createdAt }],
            createdAt,
            updatedAt: createdAt,
          });
        }
        const applied = applyVaultChange((vault) => ({
          ...vault,
          ideas: [...vault.ideas, ...ideas],
        }));
        if (!applied) return undefined;
        return {
          ids: ideas.map((idea) => idea.id),
          ideas: ideas.map((idea) => ({ id: idea.id, updatedAt: idea.updatedAt })),
          createdAt,
        };
      },

      removeTextBatchIdeas(saved) {
        const expected = new Map(saved.map((entry) => [entry.id, entry.updatedAt]));
        if (expected.size === 0) return { removed: 0, kept: 0 };
        const current = get().ideas;
        let removed = 0;
        let kept = 0;
        for (const idea of current) {
          const at = expected.get(idea.id);
          if (at === undefined) continue;
          if (at === idea.updatedAt) removed += 1;
          else kept += 1;
        }
        if (removed === 0) return { removed: 0, kept };
        const applied = applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.filter((idea) => {
            const at = expected.get(idea.id);
            return at === undefined || at !== idea.updatedAt;
          }),
        }));
        return applied ? { removed, kept } : { removed: 0, kept: 0 };
      },

      textBatchRoom(bytesEach, count) {
        const used = vaultCanonicalSerializedByteLength(currentVault(get()));
        const room = Math.max(0, MAX_EXTERNAL_VAULT_BYTES - used - 1024);
        const maxIdeas = Math.max(0, Math.floor(room / Math.max(1, bytesEach)));
        return { over: count > maxIdeas, maxIdeas };
      },

      appendTextProgressionToIdea(ideaId, draft) {
        const normalized = normalizeTextProgressionIdeaDraft(draft);
        if (!normalized || !get().ideas.some((idea) => idea.id === ideaId)) return false;
        const ideaBpm = ideaBpmFromTextProgression(normalized.bpm);
        const updatedAt = now().toISOString();
        const block = createSavedTextProgressionBlock(normalized, { idFactory, createdAt: updatedAt });
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.map((idea) => idea.id === ideaId
            ? {
                ...idea,
                progressionBlocks: [...(idea.progressionBlocks ?? []), block],
                ...(idea.bpm === undefined && ideaBpm !== undefined ? { bpm: ideaBpm } : {}),
                // P23-33: an existing idea keeps its key; a missing one is filled from the effective key only.
                ...(idea.key === undefined && (normalized.resolvedKey ?? normalized.confirmedKey) !== undefined
                  ? { key: normalized.resolvedKey ?? normalized.confirmedKey }
                  : {}),
                chordMemo: idea.chordMemo.trim() ? idea.chordMemo : normalized.summaryText,
                updatedAt,
              }
            : idea),
        }));
      },
      addSampleProgressions() {
        let created = 0;
        for (const spec of SAMPLE_PROGRESSIONS) {
          const memo = editProgressionMemo(undefined, { name: spec.name });
          // Pressing twice must not make six: a sample that is already there is skipped by its memo name.
          const exists = get().ideas.some((idea) => (idea.progressionBlocks ?? []).some((block) =>
            block.tags.includes(SAMPLE_PROGRESSION_TAG) && splitProgressionMemo(block.memo).name === memo));
          if (exists) continue;
          const draft = buildSampleProgression(spec);
          const ideaId = get().createIdeaFromTextProgression({
            title: spec.title,
            chords: draft.chords,
            summaryText: "",
            beatsPerBar: draft.beatsPerBar,
            scoreLengthBeats: draft.scoreLengthBeats,
            confirmedKey: spec.keyLabel,
            userVerified: true,
          });
          if (!ideaId) continue;
          const block = get().ideas.find((idea) => idea.id === ideaId)?.progressionBlocks?.[0];
          if (!block) continue;
          get().updateProgressionBlock(ideaId, block.id, { tags: [SAMPLE_PROGRESSION_TAG], memo });
          created += 1;
        }
        return created;
      },
      updateIdea(id, changes) {
        if (Object.prototype.hasOwnProperty.call(changes, "progressionBlocks")) {
          set({ error: "進行はIDを指定して更新してください。曲の情報で進行の一覧を置き換えることはできません。" });
          return false;
        }
        const updatedAt = now().toISOString();
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.map((idea) =>
            idea.id === id ? { ...idea, ...changes, updatedAt } : idea,
          ),
        }), true);
      },

      deleteIdea(deletion) {
        if (deletion.vaultEpoch !== get().vaultEpoch) return true;
        const { snapshot } = deletion;
        if (snapshot.parentId !== "vault") return false;
        if (resolveUndoSnapshotIndex(get().ideas, snapshot, ideaAnchor) < 0) return true;
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: removeUndoSnapshot(vault.ideas, snapshot, ideaAnchor),
        }), true);
      },

      appendBlockToIdea(ideaId, block, analysis, metadata) {
        const currentIdea = get().ideas.find((idea) => idea.id === ideaId);
        if (!currentIdea) {
          return false;
        }
        const existingAsset = metadata?.sourcePath
          ? currentIdea?.assets.find((asset) => asset.type === "midi" && asset.path === metadata.sourcePath)
          : undefined;
        const sourceAssetId = existingAsset?.id ?? (metadata?.sourcePath ? idFactory() : analysis?.sourceAssetId);
        const effectiveAnalysis = sourceAssetId ? { ...analysis, sourceAssetId } as MidiProgressionAnalysis : analysis;
        const savedBlock = toSavedProgressionBlock(block, effectiveAnalysis, {
          idFactory,
          now,
          ...voicingSourceContext(get().analysis, analysis),
        }, metadata);
        return applyVaultChange(
          (vault) => ({
            ...vault,
            ideas: vault.ideas.map((idea) =>
              idea.id === ideaId
                ? {
                    ...idea,
                    progressionBlocks: [
                      ...(idea.progressionBlocks ?? []),
                      savedBlock,
                    ],
                    assets: metadata?.sourcePath && sourceAssetId && !existingAsset
                      ? [...idea.assets, { id: sourceAssetId, type: "midi" as const, path: metadata.sourcePath }]
                      : idea.assets,
                    bpm: idea.bpm ?? ideaBpmFromTextProgression(savedBlock.bpm),
                    key: idea.key ?? savedBlock.detectedKey,
                    chordMemo: idea.chordMemo.trim()
                      ? idea.chordMemo
                      : savedBlock.summaryText,
                    updatedAt: now().toISOString(),
                  }
                : idea,
            ),
          }),
          false,
          savedBlock.sourceBassline && metadata?.confirmSourceBasslineOmission
            ? {
                omit: (vault) => omitSourceBasslineFromBlock(vault, ideaId, savedBlock.id),
                confirm: metadata.confirmSourceBasslineOmission,
              }
            : undefined,
          metadata?.onPersistenceError,
        );
      },

      updateProgressionBlock(ideaId, blockId, changes) {
        if (Object.prototype.hasOwnProperty.call(changes, "sourceBassline")) {
          set({ error: "保存済みの元ベースラインは変更できません。" });
          return false;
        }
        const idea = get().ideas.find((entry) => entry.id === ideaId);
        const block = idea?.progressionBlocks?.find((entry) => entry.id === blockId);
        if (!idea || !block) {
          return false;
        }
        const updatedAt = now().toISOString();
        const persistedChanges = changes.chords
          ? { ...changes, chords: persistChordEvents(changes.chords, idFactory) }
          : changes;
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.map((entry) => entry.id === ideaId
            ? {
                ...entry,
                progressionBlocks: (entry.progressionBlocks ?? []).map((candidate) => candidate.id === blockId
                  ? { ...candidate, ...persistedChanges, id: candidate.id }
                  : candidate),
                updatedAt,
              }
            : entry),
        }), true);
      },

      async commitProgressionOverwrite(ideaId, blockId, base, changes) {
        const fail = (message: string): ProgressionOverwriteResult => ({ ok: false, message });
        if (editorOverwriteInProgress) return fail("この進行を保存しています。");
        if (Object.prototype.hasOwnProperty.call(changes, "sourceBassline")) {
          return fail("保存済みの元ベースラインは変更できません。");
        }
        editorOverwriteInProgress = true;
        const expectedGeneration = vaultGeneration;
        try {
          return await serialVaultOperation(async () => {
            if (activeRecoveryCommit) await activeRecoveryCommit;
            const previous = activeFlush;
            if (previous) await previous.promise;
            if (activeFlush && activeFlush !== previous) return fail("Deckを保存しています。完了してからお試しください。");
            const state = get();
            if (expectedGeneration !== vaultGeneration || state.loadStatus !== "ready") {
              return fail("Deckの状態が変わりました。もう一度お試しください。");
            }
            if (state.quarantine.length) return fail(quarantineReadonlyMessage("mutation"));
            // A formerly permitted shrink may end size recovery, but only after the
            // smaller file passes the same byte budget and is acknowledged.
            const recoveringSize = state.sizeRecovery;
            const before = currentVault(state);
            const existing = getBlock(before, ideaId, blockId);
            if (!existing || base.id !== blockId) return fail("元の進行を見つけられませんでした。");
            if (Object.keys(changes).some((key) => {
              const field = key as keyof SavedProgressionBlock;
              return !sameField(base[field], existing[field]);
            })) return fail("同じ進行に別の変更がありました。編集中の内容は残っています。");
            const patch = {
              ideaId, blockId, updatedAt: now().toISOString(),
              changes: changes.chords ? { ...changes, chords: persistChordEvents(changes.chords, idFactory) } : changes,
            };
            const check = prepareBudgetedVault(mergeEditorPatch(before, patch), assertVaultCandidateSerializedBudget);
            if (!check.ok) return fail(check.message);
            const revisionToSave = changeRevision;
            clearSaveTimer();
            stagedEditorOverwrite = patch;
            const write = Promise.resolve().then(async (): Promise<ProgressionOverwriteResult> => {
              try {
                await options.repository.save(check.vault);
              } catch (error) {
                set({ saving: false });
                return fail(errorText(error, "Deckを保存できませんでした。"));
              }
              const latest = mergeEditorPatch(currentVault(get()), patch);
              const block = getBlock(latest, ideaId, blockId);
              if (!block) {
                set({ saving: false });
                return fail("元の進行を見つけられませんでした。");
              }
              savedRevision = Math.max(savedRevision, revisionToSave);
              stagedEditorOverwrite = undefined;
              set({
                ideas: latest.ideas, unsaved: changeRevision > savedRevision, saving: false, lastSavedAt: now().toISOString(),
                ...(recoveringSize ? { sizeRecovery: false, vaultEpoch: get().vaultEpoch + 1 } : {}),
              });
              return { ok: true, block };
            });
            const active = { generation: expectedGeneration, promise: write.then(() => undefined) };
            activeFlush = active;
            set({ saving: true, error: undefined });
            try {
              return await write;
            } finally {
              stagedEditorOverwrite = undefined;
              if (activeFlush === active) activeFlush = undefined;
              if (changeRevision > savedRevision) scheduleSave();
            }
          });
        } catch (error) {
          return fail(errorText(error, "Deckを保存できませんでした。"));
        } finally {
          editorOverwriteInProgress = false;
        }
      },

      createFolder(name) {
        const trimmed = name.trim();
        if (!trimmed) return { ok: false as const, reason: "empty" as const };
        if (get().folders.some((folder) => folder.name === trimmed)) return { ok: false as const, reason: "duplicate" as const };
        const folder: VaultFolder = { id: idFactory(), name: trimmed, createdAt: now().toISOString() };
        const result = applyVaultChange((vault) => ({ ...vault, folders: [...vault.folders, folder] }));
        return result === false ? { ok: false as const, reason: "readonly" as const } : { ok: true as const, id: folder.id };
      },

      renameFolder(id, name) {
        const trimmed = name.trim();
        if (!trimmed) return { ok: false as const, reason: "empty" as const };
        const folder = get().folders.find((entry) => entry.id === id);
        if (!folder) return { ok: false as const, reason: "missing" as const };
        if (get().folders.some((entry) => entry.id !== id && entry.name === trimmed)) return { ok: false as const, reason: "duplicate" as const };
        if (trimmed === folder.name) return { ok: true as const };
        const result = applyVaultChange((vault) => ({
          ...vault,
          folders: vault.folders.map((entry) => entry.id === id ? { ...entry, name: trimmed } : entry),
        }));
        return result === false ? { ok: false as const, reason: "readonly" as const } : { ok: true as const };
      },

      deleteFolder(id) {
        return applyVaultChange((vault) => ({
          ...vault,
          folders: vault.folders.filter((folder) => folder.id !== id),
          ideas: vault.ideas.map((idea) => ({
            ...idea,
            progressionBlocks: (idea.progressionBlocks ?? []).map((block) => {
              if (block.folderId !== id) return block;
              const next = { ...block };
              delete next.folderId;
              return next;
            }),
          })),
        }), true);
      },

      moveProgressionToFolder(ideaId, blockId, folderId) {
        if (folderId !== undefined && !get().folders.some((folder) => folder.id === folderId)) return false;
        // P26 C8: the moved progression goes to the end of its new group in 自分で並べた順.
        const known = new Set(get().folders.map((folder) => folder.id));
        const inGroup = (block: SavedProgressionBlock) => (block.folderId && known.has(block.folderId) ? block.folderId : undefined) === folderId;
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: placeAtGroupEnd(vault.ideas.map((idea) => idea.id === ideaId
            ? {
                ...idea,
                progressionBlocks: (idea.progressionBlocks ?? []).map((block) => {
                  if (block.id !== blockId) return block;
                  const next = { ...block };
                  if (folderId === undefined) delete next.folderId;
                  else next.folderId = folderId;
                  return next;
                }),
              }
            : idea), { ideaId, blockId }, inGroup),
        }), true);
      },

      placeProgression(ideaId, blockId, anchor, edge) {
        return applyVaultChange((vault) => ({ ...vault, ideas: placeInVaultOrder(vault.ideas, { ideaId, blockId }, anchor, edge) }));
      },

      duplicateProgressionBlock(ideaId, blockId, draft) {
        const idea = get().ideas.find((entry) => entry.id === ideaId);
        const block = idea?.progressionBlocks?.find((entry) => entry.id === blockId);
        if (!idea || !block) {
          return undefined;
        }
        const version = draft ?? block;
        const id = idFactory();
        const capturedAt = now().toISOString();
        const duplicate: SavedProgressionBlock = {
          ...version,
          id,
          chords: version.chords.map((item) => ({
            ...item,
            eventId: idFactory(),
            chord: { ...item.chord, tensions: [...item.chord.tensions] },
            alternatives: item.alternatives.map((alternative) => ({
              ...alternative,
              chord: { ...alternative.chord, tensions: [...alternative.chord.tensions] },
            })),
            warnings: [...item.warnings],
            ...(item.voicingMemory
              ? {
                  voicingMemory: {
                    ...(item.voicingMemory.playbackChoice ? { playbackChoice: item.voicingMemory.playbackChoice } : {}),
                    ...(item.voicingMemory.sourceVoicing
                      ? {
                          sourceVoicing: {
                            ...item.voicingMemory.sourceVoicing,
                            midiNotes: [...item.voicingMemory.sourceVoicing.midiNotes],
                          },
                        }
                      : {}),
                    ...(item.voicingMemory.practiceVoicingOverride
                      ? {
                          practiceVoicingOverride: {
                            ...item.voicingMemory.practiceVoicingOverride,
                            midiNotes: [...item.voicingMemory.practiceVoicingOverride.midiNotes],
                          },
                        }
                      : {}),
                  },
                }
              : {}),
          })),
          tags: [...version.tags],
          ...(version.textSource ? { textSource: savedTextSourceSchema.parse(version.textSource) } : {}),
          suppressedAutoTags: version.suppressedAutoTags?.map((tag) => ({ ...tag })),
          ...(version.sourceBassline
            ? { sourceBassline: cloneSourceBassline(version.sourceBassline) }
            : {}),
          capturedAt,
        };
        const applied = applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.map((entry) => entry.id === ideaId
            ? {
                ...entry,
                progressionBlocks: [...(entry.progressionBlocks ?? []), duplicate],
                updatedAt: capturedAt,
              }
            : entry),
        }));
        return applied ? id : undefined;
      },

      removeProgressionBlock(deletion) {
        if (deletion.vaultEpoch !== get().vaultEpoch) return true;
        const { snapshot } = deletion;
        const idea = get().ideas.find(
          (entry) => entry.id === snapshot.parentId,
        );
        const blocks = idea?.progressionBlocks ?? [];
        if (!idea) return true;
        if (resolveUndoSnapshotIndex(
          blocks,
          snapshot,
          progressionBlockAnchor,
        ) < 0) return true;
        return applyVaultChange((vault) => ({
          ...vault,
          ideas: vault.ideas.map((idea) =>
            idea.id === snapshot.parentId
              ? {
                  ...idea,
                  progressionBlocks: removeUndoSnapshot(
                    idea.progressionBlocks ?? [],
                    snapshot,
                    progressionBlockAnchor,
                  ),
                  updatedAt: now().toISOString(),
                }
              : idea,
          ),
        }), true);
      },

      analyzeMidiBytes(bytes, analyzeOptions = {}) {
        set({ analysis: { status: "analyzing" }, error: undefined });
        try {
          const result = analyzeMidi(bytes, analyzeOptions);
          const sourceData = analyzeOptions.preparedData ?? parseMidi(bytes);
          const normalized = normalizeNotes(sourceData);
          const baseVoices = buildVoices(sourceData);
          const sourceVoices = annotateVoiceRolesV2(
            baseVoices,
            normalized,
            analyzeOptions.analysisInput?.roleOverrides,
          );
          // Attach the original MIDI voicing to the candidates now, so the
          // chord the user auditions before saving is the chord they get after
          // saving. The cache is per analysis and never persisted.
          const voicingCache: SourceVoicingCache = new Map(); // V433 review #24
          const context = {
            analysis: result,
            sourceData,
            sourceVoices,
            accuracyFirst: analyzeOptions.accuracyFirst,
          };
          const enriched: MidiProgressionAnalysis = {
            ...result,
            fullTimeline: attachSourceVoicings(result.fullTimeline, context, voicingCache),
            blockCandidates: result.blockCandidates.map((block) => ({
              ...block,
              chords: attachSourceVoicings(block.chords, context, voicingCache),
              ...(block.events
                ? {
                    events: block.events.map((event) => ({
                      ...event,
                      source: attachSourceVoicing(event.source, context, voicingCache),
                    })),
                  }
                : {}),
            })),
          };
          set({ analysis: { status: "done", result: enriched, sourceData, sourceVoices } });
          return enriched;
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "MIDI could not be analyzed.";
          set({ analysis: { status: "error", error: message }, error: message });
          return undefined;
        }
      },

      clearAnalysis() {
        set({ analysis: emptyAnalysisState() });
      },

      setShowRomanNumerals(showRomanNumerals) {
        return applyVaultChange((vault) => ({
          ...vault,
          settings: { ...vault.settings, showRomanNumerals },
        }));
      },

      async refreshBackups() {
        set({ backups: await safeListBackups(options.repository) });
      },

      async exportVault(path) {
        if (get().quarantine.length > 0) {
          set({ error: quarantineReadonlyMessage("export") });
          return false;
        }        if (get().sizeRecovery) {
          set({ error: sizeRecoveryMessage("export") });
          return false;
        }
        await get().flush();
        // review #15: the file would miss the edits the flush could not save.
        if (get().unsaved) {
          set({ error: unsavedBeforeTransferMessage("export", get().error) });
          return false;
        }
        set({ error: undefined });
        try {
          await options.repository.exportTo(path);
          return true;
        } catch (error) {
          set({
            error:
              error instanceof Error
                ? error.message
                : "Deckを書き出せませんでした。",
          });
          return false;
        }
      },

      importVault(path, mode) { return serialVaultOperation(async () => {
        // V5.0.1 review D5-H01: a Deck written by a newer version is only read; nothing may replace it here.
        if (get().readonly?.kind === "future-version") {
          set({ error: FUTURE_VERSION_REPLACE_MESSAGE });
          return false;
        }
        if (get().quarantine.length > 0 && mode === "merge") {
          set({ error: quarantineReadonlyMessage("merge") });
          return false;
        }        if (get().sizeRecovery) {
          set({ error: sizeRecoveryMessage("import") });
          return false;
        }
        await get().flush();
        // review #15: an import would drop the edits the flush could not save.
        if (get().unsaved) {
          set({ error: unsavedBeforeTransferMessage("import", get().error) });
          return false;
        }
        // A failed import must not lift the recovery / readonly guard it started from.
        const loadStatusBefore = get().loadStatus;
        set({ loadStatus: "loading", error: undefined });
        try {
          const result = await options.repository.importFrom(path, { mode });
          setVault(result.vault, result.quarantine, result.sizeRecovery ?? false);
          await get().refreshBackups();
          return true;
        } catch {
          // Parser/FS exceptions may carry source bytes or a private file path.
          set({ loadStatus: loadStatusBefore, error: appCopy.ja.settingsUi.importFailed });
          return false;
        }
      }); },

      restoreBackup(backupName, restoreOptions) { return serialVaultOperation(async () => {
        if (get().readonly?.kind === "future-version") {
          set({ error: FUTURE_VERSION_REPLACE_MESSAGE });
          return false;
        }
        await get().flush();
        if (get().unsaved) {
          set({ error: unsavedBeforeTransferMessage("restore", get().error) });
          return false;
        }
        // V434-R1 H-21: a failed restore leaves the vault that was already loaded alone, including its status.
        const loadStatusBefore = get().loadStatus;
        set({ loadStatus: "loading", error: undefined });
        try {
          const result = await options.repository.restore(backupName);
          setVault(result.vault, result.quarantine, result.sizeRecovery ?? false);
          await get().refreshBackups();
          return true;
        } catch {
          // Restore diagnostics can include backup bytes. Settings owns its
          // inline message; other callers still receive a fixed shared error.
          set(restoreOptions?.failureOwner === "settings-dialog"
            ? { loadStatus: loadStatusBefore }
            : { loadStatus: loadStatusBefore, error: "バックアップを復元できませんでした。" });
          return false;
        }
      }); },

      async flush() {
        if (get().quarantine.length > 0) {
          clearSaveTimer();
          set({ error: quarantineReadonlyMessage("flush") });
          return;
        }        clearSaveTimer();
        if (activeRecoveryCommit) await activeRecoveryCommit;
        if (activeFlush) {
          await activeFlush.promise;
          if (changeRevision > savedRevision) {
            await get().flush();
          }
          return;
        }

        const revisionToSave = changeRevision;
        if (revisionToSave <= savedRevision) return;
        const generationToSave = vaultGeneration;
        const vaultToSave = currentVault(get());

        set({ saving: true, error: undefined });
        const flush = (async () => {
          try {
            await options.repository.save(vaultToSave);
            if (generationToSave !== vaultGeneration) return;
            savedRevision = Math.max(savedRevision, revisionToSave);
            set({
              unsaved: changeRevision > savedRevision,
              saving: false,
              lastSavedAt: now().toISOString(),
            });
          } catch {
            if (generationToSave !== vaultGeneration) return;
            set({ saving: false, unsaved: true, error: VAULT_AUTOSAVE_FAILURE_MESSAGE });
          }
        })();
        const active = { generation: generationToSave, promise: flush };
        activeFlush = active;
        try {
          await flush;
        } finally {
          if (activeFlush === active) activeFlush = undefined;
        }
      },
    };
  });

  return store;
}

export function initialState(): Pick<
  VaultStoreState,
  | "ideas"
  | "folders"
  | "settings"
  | "analysis"
  | "loadStatus"
  | "quarantine"
  | "sizeRecovery"
  | "recovery"
  | "readonly"
  | "unsaved"
  | "saving"
  | "backups"
  | "vaultEpoch"
  | "error"
> {
  return {
    ideas: [],
    folders: [],
    settings: createEmptyVault().settings,
    analysis: emptyAnalysisState(),
    loadStatus: "idle",
    quarantine: [],
    sizeRecovery: false,
    recovery: undefined,
    readonly: undefined,
    unsaved: false,
    saving: false,
    backups: [],
    vaultEpoch: 0,
    error: undefined,
  };
}

function emptyAnalysisState(): AnalysisState {
  return { status: "idle" };
}

async function safeListBackups(
  repository: VaultRepository,
): Promise<VaultBackup[]> {
  try {
    return await repository.listBackups();
  } catch {
    return [];
  }
}

/** What went wrong, as the screen shows it: an Error's message, or the text itself when the failure is a string (the Tauri commands reject with one). */
export function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

function vaultBudgetMessage(): string {
  return "Deck全体が16 MiB上限を超えるため保存できません。既存内容を減らすか、元ベースラインを付けずにもう一度保存してください。";
}
function quarantineReadonlyMessage(
  kind: "mutation" | "flush" | "merge" | "export",
): string {
  if (kind === "merge") return "無効レコードを隔離中のDeckへは結合できません。置換読み込みまたは正常なbackup復元を使用してください。";
  if (kind === "export") return "無効レコードを隔離中のDeckは、不完全な書き出しを防ぐためexportできません。";
  return "無効レコードを隔離中のため、このDeckは非書込みです。置換読み込みまたは正常なbackup復元で回復してください。";
}
function unsavedBeforeTransferMessage(kind: "export" | "import" | "restore", cause: string | undefined): string {
  const action = kind === "export" ? "書き出し" : kind === "restore" ? "復元" : "読み込み";
  const head = `保存できていない変更があるため、Deckの${action}を中止しました。`;
  return cause ? `${head}（${cause}）` : head;
}

const FUTURE_VERSION_REPLACE_MESSAGE =
  "このDeckは新しい版のHarmoDeckで保存されたため、読むだけで開いています。読み込みとバックアップからの復元は、新しい版で行ってください。";

function sizeRecoveryMessage(
  kind: "readonly" | "saving" | "export" | "import",
): string {
  if (kind === "saving") return "Deckの縮小保存中です。完了後にもう一度お試しください。";
  if (kind === "export") return "16 MiB未満へ縮小するまでDeckを書き出せません。";
  if (kind === "import") return "16 MiB未満へ縮小するまでDeckを読み込めません。";
  return "このDeckは上限超過のため読み取り専用です。削除または内容の縮小で16 MiB未満にしてください。";
}

function corruptPathFromDetails(details: unknown): string | undefined {
  if (!details || typeof details !== "object") {
    return undefined;
  }

  const corruptPath = (details as Record<string, unknown>).corruptPath;
  return typeof corruptPath === "string" ? corruptPath : undefined;
}

function futureVersionFromDetails(details: unknown): number | undefined {
  if (!details || typeof details !== "object") {
    return undefined;
  }

  const fileVersion = (details as Record<string, unknown>).fileVersion;
  return typeof fileVersion === "number" ? fileVersion : undefined;
}

function currentVault(state: VaultStoreState): VaultFile {
  return {
    app: "loopvault",
    fileVersion: 2,
    settings: state.settings,
    folders: state.folders,
    ideas: state.ideas,
  };
}

function normalizeTextProgressionIdeaDraft(
  draft: TextProgressionIdeaDraft,
): (TextProgressionIdeaDraft & {
  title: string;
  summaryText: string;
  nextAction: string;
  chords: ChordTimelineItem[];
  bpm?: number;
  confirmedKey?: string;
  resolvedKey?: string;
}) | undefined {
  const title = draft.title.trim().slice(0, 80);
  if (!title || (draft.bpm !== undefined && !isValidTextProgressionBpm(draft.bpm))) {
    return undefined;
  }
  const suppliedKey = draft.confirmedKey?.trim();
  const keyState = confirmedTextProgressionKeyState(suppliedKey);
  if (suppliedKey && keyState.kind !== "confirmed") return undefined;
  // P23-33: the automatic/inherited key is validated with the same canonical form, but it is kept apart
  // from `confirmedKey` (the original text's interpretation key) all the way to the block and the idea.
  const suppliedResolvedKey = draft.resolvedKey?.trim();
  const resolvedKeyState = confirmedTextProgressionKeyState(suppliedResolvedKey);
  if (suppliedResolvedKey && resolvedKeyState.kind !== "confirmed") return undefined;

  // Deliberately discard every incoming MIDI-like field. The public adapter is
  // fail-closed: only text-safe timing, chord identity, and Live MIDI practice
  // overrides are copied into the normal SavedProgressionBlock shape.
  const convertedChords = draft.chords.map(item => textProgressionChordForSave(item, draft.textSource !== undefined));
  if (convertedChords.some((chord) => chord === undefined)) return undefined;
  const chords = convertedChords.filter((chord): chord is ChordTimelineItem => chord !== undefined);
  if (chords.length !== draft.chords.length || !isSaveSafeTextProgressionTimeline(chords, draft.scoreLengthBeats, draft.beatsPerBar, draft.textSource !== undefined)) return undefined;
  const textSource = draft.textSource === undefined ? undefined : validateSavedTextSource(
    draft.textSource, chords, draft.beatsPerBar, draft.scoreLengthBeats,
    keyState.kind === "confirmed" ? keyState.key : undefined, draft.bpm,
  );
  if (draft.textSource !== undefined && textSource === undefined) return undefined;

  return {
    ...draft,
    title,
    summaryText: textProgressionSummary(chords, draft.beatsPerBar ?? 4),
    nextAction: draft.nextAction ?? "",
    chords,
    ...(textSource === undefined ? {} : { textSource }),
    ...(draft.bpm === undefined ? {} : { bpm: draft.bpm }),
    ...(keyState.kind === "confirmed" ? { confirmedKey: keyState.key } : {}),
    ...(resolvedKeyState.kind === "confirmed" ? { resolvedKey: resolvedKeyState.key } : {}),
  };
}

function validateSavedTextSource(
  source: SavedTextSourceV1,
  chords: readonly ChordTimelineItem[],
  beatsPerBar: number | undefined,
  scoreLengthBeats: number | undefined,
  confirmedKey: string | undefined,
  bpm: number | undefined,
): SavedTextSourceV1 | undefined {
  const checked = savedTextSourceSchema.safeParse(source);
  if (!checked.success) return undefined;
  const metadata = checked.data.metadata;
  if (metadata.key !== confirmedKey || metadata.bpm !== bpm) return undefined;
  const parsed = parseUnifiedText(checked.data.rawText, {
    beat: metadata.beat,
    ...(metadata.key === undefined ? {} : { key: metadata.key, confirmed: true }),
    ...(metadata.bpm === undefined ? {} : { bpm: metadata.bpm }),
    ...(metadata.capo === undefined ? {} : { capo: metadata.capo }),
  });
  if (!parsed.canConvert
    || beatsPerBar !== parsed.beatsPerBar
    || scoreLengthBeats !== parsed.scoreLengthBeats
    || JSON.stringify(checked.data) !== JSON.stringify(buildSavedTextSource(asExtendedTextResult(parsed)))) return undefined;
  // P24-fix-1: the chords may be the old one-per-harmonic-span list or the new one-per-attack list. Both
  // are built from the same typed text, so both can be checked exactly.
  const spanWise = chords.length === parsed.spans.length && chords.every((item, index) => {
    const span = parsed.spans[index]!;
    return Math.abs(textAbsoluteBeat(item, parsed.beatsPerBar) - span.startBeat) <= 1e-9
      && Math.abs(item.durationBeats - span.durationBeats) <= 1e-9
      && sameTextProgressionChord(span.chord, item.chord)
      && item.chord.label === span.chord.label;
  });
  if (spanWise) return checked.data;
  const attackWise = chords.length === textAttackPlacements(parsed.spans).length && chords.every((item, index) => {
    const place = textAttackPlacements(parsed.spans)[index]!;
    return Math.abs(textAbsoluteBeat(item, parsed.beatsPerBar) - place.beat) <= 1e-9
      && Math.abs(item.durationBeats - place.durationBeats) <= 1e-9
      && sameTextProgressionChord(place.chord, item.chord)
      && item.chord.label === place.chord.label;
  });
  return attackWise ? checked.data : undefined;
}

function createSavedTextProgressionBlock(
  draft: TextProgressionIdeaDraft & {
    summaryText: string;
    chords: ChordTimelineItem[];
    bpm?: number;
    confirmedKey?: string;
    resolvedKey?: string;
  },
  context: { idFactory: () => string; createdAt: string },
): SavedProgressionBlock {
  const beatsPerBar = draft.beatsPerBar ?? 4;
  const start = draft.scoreLengthBeats === undefined ? textAbsoluteBeat(draft.chords[0]!, beatsPerBar) : 0;
  const end = draft.scoreLengthBeats ?? (textAbsoluteBeat(draft.chords[draft.chords.length - 1]!, beatsPerBar)
    + draft.chords[draft.chords.length - 1]!.durationBeats);
  const startBar = Math.floor(start / beatsPerBar) + 1;
  const endBar = Math.ceil(end / beatsPerBar);
  return {
    id: context.idFactory(),
    startBar,
    endBar,
    lengthBars: endBar - startBar + 1,
    ...(draft.scoreLengthBeats === undefined ? {} : { sourceStartBeat: start, sourceEndBeat: end }),
    summaryText: draft.summaryText,
    chords: persistChordEvents(draft.chords, context.idFactory),
    ...(draft.textSource === undefined ? {} : { textSource: draft.textSource }),
    // P23-33: the effective key (manual, inherited or inferred) is what the block is saved with; a
    // human-confirmed key is still the fallback when no effective key was resolved.
    ...(draft.resolvedKey === undefined && draft.confirmedKey === undefined
      ? {}
      : { detectedKey: draft.resolvedKey ?? draft.confirmedKey }),
    ...(draft.bpm === undefined ? {} : { bpm: draft.bpm }),
    timeSignature: `${beatsPerBar}/4`,
    tags: [],
    capturedAt: context.createdAt,
    // Required existing field; this is true text-parser provenance, not a MIDI
    // analyzer, source-analyzer, or source-weight claim.
    analyzerVersion: TEXT_PROGRESSION_ANALYZER_VERSION,
    userEdited: draft.userEdited ?? false,
    userVerified: draft.userVerified ?? false,
  };
}

function textProgressionChordForSave(item: ChordTimelineItem, extended = false): ChordTimelineItem | undefined {
  const canonical = extended ? parseExtendedTextChordLabel(item.chord.label) : parseTextChordLabel(item.chord.label);
  // Validate the supplied structural fields before canonicalising the label, so
  // a direct caller cannot smuggle a mismatched chord object through this API.
  if (!canonical || !sameTextProgressionChord(canonical, item.chord)) return undefined;
  const memory = textPracticeVoicingForSave(item.voicingMemory, canonical);
  return {
    bar: item.bar,
    beat: item.beat,
    durationBeats: item.durationBeats,
    chord: { ...canonical, label: extended ? item.chord.label : explicitSlashLabel(canonical), tensions: [...canonical.tensions] },
    // Text entry never supplies MIDI analyzer confidence or alternatives.
    confidence: 0,
    alternatives: [],
    warnings: [],
    ...(memory === undefined ? {} : { voicingMemory: memory }),
  };
}

/** Only compatible Live MIDI or verified Text style snapshots can cross the text save boundary. */
function textPracticeVoicingForSave(
  memory: ChordTimelineItem["voicingMemory"],
  chord: ChordTimelineItem["chord"],
): ChordTimelineItem["voicingMemory"] | undefined {
  const practice = memory?.practiceVoicingOverride;
  if (
    !practice
    || (
      practice.source !== "live-played"
      && !isTextProgressionStyleSnapshot(practice, chord)
      // P25-03 C11: the dock's hand-edited notes cross the boundary too (checked as 2–10 distinct pitches).
      && !(practice.source === "manual" && practice.extractorVersion === TEXT_HAND_EXTRACTOR_VERSION)
    )
    || practice.representation !== "simultaneous-voicing"
    || !isValidVoicingSnapshot(practice)
    || (practice.source === "manual" && !practice.extractorVersion?.startsWith("text-style-v1:") && !basicNotesValid(practice.midiNotes))
    || voicingCompatibility(practice, chord) !== "compatible"
    || practice.source === "manual" && practice.extractorVersion?.startsWith("text-style-v1:")
      && !isUsablePracticeVoicing(practice, chord)
  ) return undefined;
  return {
    practiceVoicingOverride: {
      ...practice,
      midiNotes: [...practice.midiNotes],
    },
  };
}
/**
 * The public store adapter revalidates the parser's save-safe boundary:
 * Explicit score extents allow bounded integer-beat rests and holds, never
 * overlaps. Legacy callers retain contiguous 1/2/4-cell bar validation.
 */
function isSaveSafeTextProgressionTimeline(
  chords: readonly ChordTimelineItem[], scoreLengthBeats?: number, beatsPerBar = 4, extended = false,
): boolean {
  if (!Number.isInteger(beatsPerBar) || beatsPerBar < 1 || beatsPerBar > 12) return false;
  if (scoreLengthBeats !== undefined) {
    const maxBars = extended ? EXTENDED_TEXT_LIMITS.maxBars : TEXT_PROGRESSION_MAX_BARS;
    const maxEvents = extended ? EXTENDED_TEXT_LIMITS.maxHarmonicSpans : TEXT_PROGRESSION_MAX_TOKENS;
    if (!Number.isSafeInteger(scoreLengthBeats) || scoreLengthBeats < beatsPerBar
      || scoreLengthBeats > maxBars * beatsPerBar || scoreLengthBeats % beatsPerBar !== 0
      || chords.length > maxEvents) return false;
    let end = 0;
    for (const event of chords) {
      if (!isValidTextProgressionChord(event, beatsPerBar, maxBars, extended)) return false;
      const onset = textAbsoluteBeat(event, beatsPerBar);
      if (onset < end - 1e-9 || onset + event.durationBeats > scoreLengthBeats + 1e-9) return false;
      end = onset + event.durationBeats;
    }
    return true;
  }
  if (chords.length < 1 || chords.length > TEXT_PROGRESSION_MAX_TOKENS) return false;
  const eventsByBar = new Map<number, ChordTimelineItem[]>();
  let cursor: number | undefined;
  for (const chord of chords) {
    if (!isValidTextProgressionChord(chord)) return false;
    const parsed = parseTextChordLabel(chord.chord.label);
    if (!parsed || !sameTextProgressionChord(parsed, chord.chord)) return false;
    const start = textAbsoluteBeat(chord);
    const end = start + chord.durationBeats;
    if (
      start < 0
      || end > TEXT_PROGRESSION_MAX_BARS * TEXT_PROGRESSION_BEATS_PER_BAR
      || start % TEXT_PROGRESSION_BEATS_PER_BAR + chord.durationBeats > TEXT_PROGRESSION_BEATS_PER_BAR
    ) return false;
    if (cursor === undefined) {
      if (start !== 0) return false;
    } else if (start !== cursor) {
      return false;
    }
    cursor = end;
    const events = eventsByBar.get(chord.bar) ?? [];
    events.push(chord);
    eventsByBar.set(chord.bar, events);
  }
  if (cursor === undefined || cursor % 4 !== 0) return false;
  return [...eventsByBar.values()].every((events) => {
    const duration = events.length === 1 ? 4 : events.length === 2 ? 2 : events.length === 4 ? 1 : undefined;
    return duration !== undefined && events.every((event) => event.durationBeats === duration);
  });
}

function isValidTextProgressionChord(
  item: ChordTimelineItem, beatsPerBar = 4,
  maxBars = TEXT_PROGRESSION_MAX_BARS, fractional = false,
): boolean {
  return Number.isInteger(item.bar)
    && item.bar >= 1
    && item.bar <= maxBars
    && Number.isFinite(item.beat)
    && (fractional || Number.isInteger(item.beat))
    && item.beat >= 1
    && item.beat < beatsPerBar + 1
    && Number.isFinite(item.durationBeats)
    && (fractional || Number.isInteger(item.durationBeats))
    && item.durationBeats > 0
    && item.durationBeats <= maxBars * beatsPerBar;
}

function sameTextProgressionChord(
  parsed: NonNullable<ReturnType<typeof parseChordLabel>>,
  supplied: ChordTimelineItem["chord"],
): boolean {
  return parsed.root === supplied.root
    && parsed.altered === supplied.altered
    && parsed.quality === supplied.quality
    && parsed.bass === supplied.bass
    && parsed.tensions.length === supplied.tensions.length
    && parsed.tensions.every((tension, index) => tension === supplied.tensions[index])
    && (parsed.omissions ?? []).join("|") === (supplied.omissions ?? []).join("|");
}

function textProgressionSummary(chords: readonly ChordTimelineItem[], beatsPerBar = 4): string {
  if (!chords.length) return "Rest";
  const firstBar = chords[0]!.bar;
  const last = chords[chords.length - 1]!;
  const lastBar = Math.ceil((textAbsoluteBeat(last, beatsPerBar) + last.durationBeats) / beatsPerBar);
  const cells: string[] = [];
  for (let bar = firstBar; bar <= lastBar; bar += 1) {
    const labels = chords.filter((chord) => chord.bar === bar).map((chord) => chord.chord.label);
    cells.push(labels.join(" / "));
  }
  return `| ${cells.join(" | ")} |`;
}

function textAbsoluteBeat(item: Pick<ChordTimelineItem, "bar" | "beat">, beatsPerBar = 4): number {
  return (item.bar - 1) * beatsPerBar + item.beat - 1;
}

function isValidTextProgressionBpm(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 30 && value <= 240;
}

/**
 * V434-R1 H-19: the text BPM is 30–240 and may have a fraction; a `SongIdea.bpm` is an integer 40–300.
 * Only a value that rounds into that range is copied, so one out-of-range text cannot fail every save.
 */
function ideaBpmFromTextProgression(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded >= 40 && rounded <= 300 ? rounded : undefined;
}
export function toSavedProgressionBlock(
  block: SavedProgressionBlock | ProgressionBlockCandidate,
  analysis: MidiProgressionAnalysis | undefined,
  context: {
    idFactory: () => string;
    now: () => Date;
    sourceData?: MidiSongData;
    sourceVoices?: Voice[];
  },
  metadata: ProgressionSaveMetadata = {},
): SavedProgressionBlock {
  if ("capturedAt" in block) {
    return {
      ...block,
      chords: persistChordEvents(block.chords, context.idFactory),
      ...(block.sourceBassline
        ? { sourceBassline: cloneSourceBassline(block.sourceBassline) }
        : {}),
    };
  }

  const barLengthBeats = beatsPerBar(analysis?.timeSignature);
  // Save what the candidate actually showed. The v2 event slice keeps both
  // chords of a two-chord bar, keeps a sustained chord's length, and includes a
  // chord that sustained in from before the block; `chords` only holds events
  // that start inside it.
  const savedChords = block.events?.length
    ? candidateEventsAsTimeline(block.events, block.startBar, barLengthBeats)
    : block.chords;
  // P17-02: the source position is the screen position mapped back through the cuts.
  // A range that crosses a cut has no single original position, so both beats are left out.
  const removedBars = metadata.removedBars ?? [];
  // P17-02: a range that crosses a cut has no single original position, and no
  // voicing is taken from a position at all (the chords keep what they sound as).
  const crossesCut = screenToSource((block.startBar - 1) * barLengthBeats, block.endBar * barLengthBeats, removedBars).length > 1;
  const sourceRange = !crossesCut && savedChords.length > 0 ? (() => {
    const screenStart = Math.min(...savedChords.map((item) => (item.bar - 1) * barLengthBeats + item.beat - 1));
    const screenEnd = Math.max(...savedChords.map((item) => (item.bar - 1) * barLengthBeats + item.beat - 1 + item.durationBeats));
    const ranges = screenToSource(screenStart, screenEnd, removedBars);
    return ranges.length === 1 ? { sourceStartBeat: ranges[0]!.start, sourceEndBeat: ranges[0]!.end } : undefined;
  })() : undefined;
  return {
    id: context.idFactory(),
    ...(analysis?.sourceAssetId ? { sourceAssetId: analysis.sourceAssetId } : {}),
    ...(analysis?.fileName ? { sourceFileName: analysis.fileName } : {}),
    ...(analysis?.sourceFingerprint ? { sourceFingerprint: analysis.sourceFingerprint } : {}),
    ...sourceRange,
    startBar: block.startBar,
    endBar: block.endBar,
    lengthBars: block.lengthBars,
    summaryText: block.summaryText,
    chords: persistChordEvents(
      savedChords.map((item) => crossesCut
        ? item
        : attachExtractedVoicing(
          item,
          analysis,
          context.sourceData,
          context.sourceVoices,
          barLengthBeats,
          removedBars,
        )),
      context.idFactory,
    ),
    ...(analysis?.detectedKey ? { detectedKey: analysis.detectedKey } : {}),
    ...(analysis?.bpm && analysis.tempoDiagnostics?.provenance !== "SMF_DEFAULT"
      ? { bpm: analysis.bpm } : {}),
    ...(analysis?.timeSignature ? { timeSignature: analysis.timeSignature } : {}),
    memo: savedBlockMemo(block.warnings, metadata.memoNote),
    tags: [],
    capturedAt: context.now().toISOString(),
    analyzerVersion: analysis?.analyzerVersion ?? "unknown",
    ...(analysis?.analyzerVersion ? { sourceAnalyzerVersion: analysis.analyzerVersion } : {}),
    sourceWeightsVersion: "phase3.6-v1",
    userEdited: metadata.userEdited ?? false,
    userVerified: metadata.userVerified ?? false,
    ...(metadata.sourceBassline
      ? { sourceBassline: cloneSourceBassline(metadata.sourceBassline) }
      : {}),
  };
}

function omitSourceBasslineFromBlock(
  vault: VaultFile,
  ideaId: string,
  blockId: string,
): VaultFile {
  return {
    ...vault,
    ideas: vault.ideas.map((idea) => idea.id === ideaId
      ? {
          ...idea,
          progressionBlocks: (idea.progressionBlocks ?? []).map((block) => {
            if (block.id !== blockId) return block;
            const { sourceBassline, ...withoutSourceBassline } = block;
            void sourceBassline;
            return withoutSourceBassline;
          }),
        }
      : idea),
  };
}
function cloneSourceBassline(snapshot: SourceBasslineSnapshotV1): SourceBasslineSnapshotV1 {
  return sourceBasslineSnapshotSchema.parse(snapshot);
}

function voicingSourceContext(
  state: AnalysisState,
  analysis: MidiProgressionAnalysis | undefined,
): Pick<AnalysisState, "sourceData" | "sourceVoices"> {
  if (!analysis || !state.result) return {};
  const matches = state.result === analysis
    || (
      state.result.sourceFingerprint !== undefined
      && state.result.sourceFingerprint === analysis.sourceFingerprint
    );
  return matches
    ? {
        ...(state.sourceData ? { sourceData: state.sourceData } : {}),
        ...(state.sourceVoices ? { sourceVoices: state.sourceVoices } : {}),
      }
    : {};
}

/**
 * Save-time source voicing.
 *
 * Delegates to the same extraction the capture preview uses, which is what
 * guarantees the saved progression sounds like the candidate that was
 * auditioned. An event that already carries a source voicing keeps it.
 */
function attachExtractedVoicing(
  item: SavedProgressionBlock["chords"][number],
  analysis: MidiProgressionAnalysis | undefined,
  sourceData: MidiSongData | undefined,
  sourceVoices: Voice[] | undefined,
  meter: number,
  removedBars: readonly BeatRange[],
): SavedProgressionBlock["chords"][number] {
  if (item.voicingMemory?.sourceVoicing) {
    return item.voicingMemory.playbackChoice === undefined
      ? { ...item, voicingMemory: { ...item.voicingMemory, playbackChoice: "SOURCE" } }
      : item;
  }
  // P17-02: never take a voicing from a position that is no longer the chord's
  // original time. A chord that crosses a cut keeps what it already has.
  const start = (item.bar - 1) * meter + item.beat - 1;
  const ranges = screenToSource(start, start + item.durationBeats, removedBars);
  if (ranges.length !== 1) return item;
  return attachSourceVoicing(item, { analysis, sourceData, sourceVoices, position: { startBeat: ranges[0]!.start, endBeat: ranges[0]!.end } });
}

function persistChordEvents(
  chords: readonly SavedProgressionBlock["chords"][number][],
  idFactory: () => string,
): SavedProgressionBlock["chords"] {
  return chords.map((item) => ({
    ...item,
    alternatives: item.alternatives.slice(
      0,
      MAX_PERSISTED_CHORD_ALTERNATIVES,
    ),
    eventId: isTemporaryEventId(item.eventId) ? idFactory() : item.eventId,
  }));
}

function isTemporaryEventId(eventId: string | undefined): boolean {
  return eventId === undefined
    || eventId.startsWith("legacy:")
    || eventId.includes(":insert:")
    || eventId.includes(":right:")
    || eventId.includes(":advisor:");
}
