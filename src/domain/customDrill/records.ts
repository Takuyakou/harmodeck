/** V420-CD: Custom Drill's own file (namespace `custom-drill`). It never reads or writes the Vault or another practice file. */
import { isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { BrowserPracticeStorage, TauriPracticeStorage } from "../../features/bass-practice/infra/repository/practiceStorage";
import type { PracticeStorage, PracticeStoredDocument } from "../../features/bass-practice/infra/repository/practiceRepository";
import { EMPTY_PROGRESS, recordLap, recordListened, recordSwappedCheck, type DrillEntry, type DrillLapSummary } from "./progress";
import { DRILL_RULES } from "./rules";
import { SAMPLE_PACKS } from "./samples";
import { CUSTOM_DRILL_APP, CUSTOM_DRILL_NAMESPACE, type DrillPackV1 } from "./types";
import { drillPackSchema } from "./validate";
import type { DrillCalibration } from "./calibration";

const stage = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const iso = z.string().datetime();
const summarySchema = z.object({
  stage, at: iso, passed: z.boolean(),
  timingRatio: z.number().min(0).max(1), pitchRatio: z.number().min(0).max(1),
  meanDeviationMs: z.number().finite(), sdMs: z.number().min(0).finite(),
  misses: z.number().int().min(0), extras: z.number().int().min(0),
}).strict();
const progressSchema = z.object({
  passedStage: z.union([z.literal(0), stage]),
  streak: z.number().int().min(0),
  streakStage: stage.optional(),
  clearedAt: iso.optional(),
  checkedAt: iso.optional(),
  lastPlayedAt: iso.optional(),
  last: summarySchema.optional(),
}).strict();
const entrySchema = z.object({
  id: z.string().min(1).max(80),
  pack: drillPackSchema,
  sampleId: z.string().min(1).max(80).optional(),
  createdAt: iso,
  progress: progressSchema,
}).strict();

export const customDrillFileSchema = z.object({
  app: z.literal(CUSTOM_DRILL_APP),
  fileVersion: z.literal(1),
  version: z.literal(1),
  contentVersion: z.literal(1),
  revision: z.number().int().positive(),
  entries: z.record(z.string().min(1).max(80), entrySchema),
  /** Every sample id ever put in this file (a deleted sample is not seeded again; 見本を戻す brings it back). */
  seededSamples: z.array(z.string().min(1).max(80)),
  calibration: z.object({ offsetMs: z.number().int().min(-500).max(500), sdMs: z.number().min(0), kept: z.number().int().min(0), at: iso }).strict().optional(),
}).strict();

export interface CustomDrillFile {
  readonly app: typeof CUSTOM_DRILL_APP;
  readonly fileVersion: 1;
  readonly version: 1;
  readonly contentVersion: 1;
  readonly revision: number;
  readonly entries: Readonly<Record<string, DrillEntry>>;
  readonly seededSamples: readonly string[];
  readonly calibration?: DrillCalibration & { readonly at: string };
}

export function emptyCustomDrillFile(): CustomDrillFile {
  return { app: CUSTOM_DRILL_APP, fileVersion: 1, version: 1, contentVersion: 1, revision: 1, entries: {}, seededSamples: [] };
}

/** Samples not seeded yet are put in (a new version may add one); ids already seeded are left as they are. */
export function withSeededSamples(file: CustomDrillFile, at: string): CustomDrillFile {
  const missing = SAMPLE_PACKS.filter((sample) => !file.seededSamples.includes(sample.id));
  if (!missing.length) return file;
  const entries = { ...file.entries };
  for (const sample of missing) entries[sample.id] = { id: sample.id, pack: sample.pack, sampleId: sample.id, createdAt: at, progress: EMPTY_PROGRESS };
  return { ...file, entries, seededSamples: [...file.seededSamples, ...missing.map((sample) => sample.id)] };
}

/** Samples that were seeded and later deleted (「見本を戻す」 brings these back). */
export function deletedSampleIds(file: CustomDrillFile): string[] {
  return SAMPLE_PACKS.map((sample) => sample.id).filter((id) => file.seededSamples.includes(id) && !file.entries[id]);
}

export type ParseCustomDrill = { ok: true; file: CustomDrillFile } | { ok: false; error: "not-json" | "future-version" | "invalid-shape" };

export function parseCustomDrill(raw: string): ParseCustomDrill {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { ok: false, error: "not-json" }; }
  if (!value || typeof value !== "object") return { ok: false, error: "invalid-shape" };
  const envelope = value as { fileVersion?: unknown; version?: unknown; contentVersion?: unknown };
  if ((typeof envelope.fileVersion === "number" && envelope.fileVersion > 1)
    || (typeof envelope.version === "number" && envelope.version > 1)
    || (typeof envelope.contentVersion === "number" && envelope.contentVersion > 1)) return { ok: false, error: "future-version" };
  const parsed = customDrillFileSchema.safeParse(value);
  return parsed.success ? { ok: true, file: parsed.data as unknown as CustomDrillFile } : { ok: false, error: "invalid-shape" };
}

const timestampToken = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export class CustomDrillLimitError extends Error {
  constructor() { super(`ドリルは ${DRILL_RULES.maxPacks} 個までです。使わない物を消してください。`); }
}

/** Own canonical file, backups and CAS (the Harmony Lab repository's shape). */
export class CustomDrillRepository {
  private current?: PracticeStoredDocument;
  private blocked = true;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly storage: PracticeStorage,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = () => `pk-${globalThis.crypto.randomUUID()}`,
  ) {}

  /** The file with the samples seeded (in memory; written with the next change). */
  load(): Promise<CustomDrillFile> {
    // review #26: a load waits for the reads and writes before it (two at once restored a broken file twice).
    const result = this.queue.then(() => this.read());
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async read(): Promise<CustomDrillFile> {
    const raw = await this.storage.readCommitted();
    this.current = raw;
    this.blocked = true;
    const at = this.now().toISOString();
    if (raw) {
      const parsed = parseCustomDrill(raw.contents);
      if (parsed.ok) { this.blocked = false; return withSeededSamples(parsed.file, at); }
      if (parsed.error === "future-version") throw new Error("Custom Drill の記録は新しい版の形式です。この記録を保持しています。");
    }
    const [backups, artifacts] = await Promise.all([this.storage.listBackups(), this.storage.listRecoveryArtifacts()]);
    if (!raw && !backups.length && !artifacts.length) {
      this.blocked = false;
      return withSeededSamples(emptyCustomDrillFile(), at);
    }
    for (const backup of backups) {
      const document = await this.storage.readBackup(backup.name);
      const parsed = parseCustomDrill(document.contents);
      if (!parsed.ok) continue;
      if (raw) await this.storage.quarantineCommitted(timestampToken(), raw.token);
      this.current = undefined;
      const restored = await this.persist(parsed.file);
      this.blocked = false;
      return withSeededSamples(restored, at);
    }
    throw new Error("Custom Drill の記録を読めません。この記録を保持しています。");
  }

  private async persist(file: CustomDrillFile): Promise<CustomDrillFile> {
    const next = customDrillFileSchema.parse({ ...file, revision: (this.current?.revision ?? 0) + 1 }) as unknown as CustomDrillFile;
    await this.storage.commit(JSON.stringify(next, null, 2) + "\n", timestampToken(), this.current?.revision, this.current?.token);
    this.current = await this.storage.readCommitted();
    return next;
  }

  private mutate(update: (file: CustomDrillFile) => CustomDrillFile): Promise<CustomDrillFile> {
    const result = this.queue.then(async () => {
      const file = await this.read();
      if (this.blocked) throw new Error("Custom Drill の記録の復旧が必要です。");
      const next = update(file);
      if (JSON.stringify(file) === JSON.stringify(next)) return file;
      return this.persist(next);
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  private withEntry(id: string, change: (entry: DrillEntry) => DrillEntry): Promise<CustomDrillFile> {
    return this.mutate((file) => {
      const entry = file.entries[id];
      return entry ? { ...file, entries: { ...file.entries, [id]: change(entry) } } : file;
    });
  }

  /** A pasted pack that passed `readPastedPack`. Refused at 100. Returns the new id. */
  async addPack(pack: DrillPackV1): Promise<{ id: string; file: CustomDrillFile }> {
    const id = this.newId();
    const file = await this.mutate((current) => {
      if (Object.keys(current.entries).length >= DRILL_RULES.maxPacks) throw new CustomDrillLimitError();
      return { ...current, entries: { ...current.entries, [id]: { id, pack, createdAt: this.now().toISOString(), progress: EMPTY_PROGRESS } } };
    });
    return { id, file };
  }

  /** The pack, its stages and its laps go together; the calibration stays. */
  deletePack(id: string): Promise<CustomDrillFile> {
    return this.mutate((file) => {
      if (!file.entries[id]) return file;
      const entries = { ...file.entries };
      delete entries[id];
      return { ...file, entries };
    });
  }

  /** 「見本を戻す」: the deleted samples come back, not started. */
  restoreSamples(): Promise<CustomDrillFile> {
    return this.mutate((file) => {
      const at = this.now().toISOString();
      const entries = { ...file.entries };
      for (const sample of SAMPLE_PACKS) {
        if (file.seededSamples.includes(sample.id) && !entries[sample.id]) {
          entries[sample.id] = { id: sample.id, pack: sample.pack, sampleId: sample.id, createdAt: at, progress: EMPTY_PROGRESS };
        }
      }
      return { ...file, entries };
    });
  }

  recordListened(id: string): Promise<CustomDrillFile> {
    const at = this.now().toISOString();
    return this.withEntry(id, (entry) => ({ ...entry, progress: recordListened(entry.progress, at) }));
  }

  recordLap(id: string, summary: DrillLapSummary): Promise<CustomDrillFile> {
    return this.withEntry(id, (entry) => ({ ...entry, progress: recordLap(entry.progress, summary) }));
  }

  /** V420-CD-3: a passed stage-5 lap on a swapped progression (only the next-day check is written). */
  recordSwappedCheck(id: string, summary: DrillLapSummary): Promise<CustomDrillFile> {
    return this.withEntry(id, (entry) => ({ ...entry, progress: recordSwappedCheck(entry.progress, summary) }));
  }

  saveCalibration(calibration: DrillCalibration): Promise<CustomDrillFile> {
    const at = this.now().toISOString();
    return this.mutate((file) => ({ ...file, calibration: { offsetMs: calibration.offsetMs, sdMs: calibration.sdMs, kept: calibration.kept, at } }));
  }
}

let repository: CustomDrillRepository | undefined;
export const runtimeCustomDrillRepository = () => repository ??= new CustomDrillRepository(isTauri()
  ? new TauriPracticeStorage(undefined, CUSTOM_DRILL_NAMESPACE)
  : new BrowserPracticeStorage(window.localStorage, CUSTOM_DRILL_NAMESPACE));
