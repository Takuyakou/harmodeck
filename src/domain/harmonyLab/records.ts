/** P27-01: the Harmony Lab's own file (namespace `harmony-lab`), never the Vault or the Dojo record. */
import { isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { BrowserPracticeStorage, TauriPracticeStorage } from "../../features/bass-practice/infra/repository/practiceStorage";
import type { PracticeStorage, PracticeStoredDocument } from "../../features/bass-practice/infra/repository/practiceRepository";
import {
  HARMONY_LAB_APP, HARMONY_LAB_NAMESPACE, emptyHarmonyLabFile,
  type HarmonyKey, type HarmonyLabFile, type HarmonyLabResumeTarget, type HarmonyMode,
} from "./types";

const keySchema = z.number().int().min(0).max(11);
const drillRecordSchema = z.object({
  guidedDoneKeys: z.array(keySchema),
  recallDoneKeys: z.array(keySchema),
  lastKey: keySchema.optional(),
  lastMode: z.enum(["guided", "recall"]).optional(),
  lastPracticedAt: z.string().datetime().optional(),
}).strict();
const cofRecordSchema = z.object({
  lastPracticedAt: z.string().datetime().optional(),
  count: z.number().int().min(0),
  lastSessionId: z.string().min(1).max(200).optional(),
}).strict();
const resumeSchema = z.object({
  unitId: z.string().min(1).max(80),
  drillId: z.string().min(1).max(80),
  key: keySchema,
  mode: z.enum(["guided", "recall"]),
  at: z.string().datetime(),
}).strict();

export const harmonyLabFileSchema = z.object({
  app: z.literal(HARMONY_LAB_APP),
  fileVersion: z.literal(1),
  version: z.literal(1),
  contentVersion: z.literal(1),
  revision: z.number().int().positive(),
  units: z.record(z.string().min(1).max(80), z.object({ drills: z.record(z.string().min(1).max(80), drillRecordSchema) }).strict()),
  circleOfFifthsKeys: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), cofRecordSchema),
  circleOfFifthsLastKey: keySchema.optional(),
  lastResume: resumeSchema.optional(),
}).strict();

export type ParseHarmonyLab = { ok: true; file: HarmonyLabFile } | { ok: false; error: "not-json" | "future-version" | "invalid-shape" };

export function parseHarmonyLab(raw: string): ParseHarmonyLab {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { ok: false, error: "not-json" }; }
  if (!value || typeof value !== "object") return { ok: false, error: "invalid-shape" };
  const envelope = value as { fileVersion?: unknown; version?: unknown };
  if ((typeof envelope.fileVersion === "number" && envelope.fileVersion > 1)
    || (typeof envelope.version === "number" && envelope.version > 1)) return { ok: false, error: "future-version" };
  const parsed = harmonyLabFileSchema.safeParse(value);
  return parsed.success ? { ok: true, file: parsed.data as unknown as HarmonyLabFile } : { ok: false, error: "invalid-shape" };
}

const timestampToken = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** Own canonical/backups/CAS; never reads or writes another practice file. */
export class HarmonyLabRepository {
  private current?: PracticeStoredDocument;
  private blocked = true;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: PracticeStorage) {}

  async load(): Promise<HarmonyLabFile> {
    const raw = await this.storage.readCommitted();
    this.current = raw;
    this.blocked = true;
    if (raw) {
      const parsed = parseHarmonyLab(raw.contents);
      if (parsed.ok) {
        this.blocked = false;
        return parsed.file;
      }
      if (parsed.error === "future-version") throw new Error("和声ラボの記録は新しい版の形式です。この記録を保持しています。");
    }
    const [backups, artifacts] = await Promise.all([this.storage.listBackups(), this.storage.listRecoveryArtifacts()]);
    if (!raw && !backups.length && !artifacts.length) {
      this.blocked = false;
      return emptyHarmonyLabFile();
    }
    for (const backup of backups) {
      const document = await this.storage.readBackup(backup.name);
      const parsed = parseHarmonyLab(document.contents);
      if (!parsed.ok) continue;
      if (raw) await this.storage.quarantineCommitted(timestampToken(), raw.token);
      this.current = undefined;
      const restored = await this.persist(parsed.file);
      this.blocked = false;
      return restored;
    }
    throw new Error("和声ラボの記録を読めません。この記録を保持しています。");
  }

  private async persist(file: HarmonyLabFile): Promise<HarmonyLabFile> {
    const next = harmonyLabFileSchema.parse({ ...file, revision: (this.current?.revision ?? 0) + 1 }) as unknown as HarmonyLabFile;
    await this.storage.commit(JSON.stringify(next, null, 2) + "\n", timestampToken(), this.current?.revision, this.current?.token);
    this.current = await this.storage.readCommitted();
    return next;
  }

  private mutate(update: (file: HarmonyLabFile) => HarmonyLabFile): Promise<HarmonyLabFile> {
    const result = this.queue.then(async () => {
      const file = await this.load();
      if (this.blocked) throw new Error("和声ラボの記録の復旧が必要です。");
      const next = update(file);
      if (JSON.stringify(file) === JSON.stringify(next)) return file;
      return this.persist(next);
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Guided or Recall completion. A revealed Recall attempt keeps its resume point but not the mastery key. */
  recordDrillCompletion(input: {
    readonly unitId: string; readonly drillId: string; readonly key: HarmonyKey; readonly mode: HarmonyMode;
    readonly assisted: boolean; readonly completedAt?: string;
  }): Promise<HarmonyLabFile> {
    return this.mutate((file) => {
      const at = input.completedAt ?? new Date().toISOString();
      const unit = file.units[input.unitId] ?? { drills: {} };
      const existing = unit.drills[input.drillId] ?? { guidedDoneKeys: [], recallDoneKeys: [] };
      const list = input.mode === "guided" ? existing.guidedDoneKeys : existing.recallDoneKeys;
      const add = !(input.mode === "recall" && input.assisted) && !list.includes(input.key);
      const nextRecord = {
        ...existing,
        guidedDoneKeys: input.mode === "guided" && add ? [...existing.guidedDoneKeys, input.key] : existing.guidedDoneKeys,
        recallDoneKeys: input.mode === "recall" && add ? [...existing.recallDoneKeys, input.key] : existing.recallDoneKeys,
        lastKey: input.key,
        lastMode: input.mode,
        lastPracticedAt: at,
      };
      return {
        ...file,
        units: { ...file.units, [input.unitId]: { drills: { ...unit.drills, [input.drillId]: nextRecord } } },
        lastResume: { unitId: input.unitId, drillId: input.drillId, key: input.key, mode: input.mode, at },
      };
    });
  }

  /** One count per session: the same sessionId sent twice is an idempotent no-op. */
  recordCofCompletion(input: { readonly key: HarmonyKey; readonly sessionId: string; readonly completedAt?: string }): Promise<HarmonyLabFile> {
    return this.mutate((file) => {
      const at = input.completedAt ?? new Date().toISOString();
      const existing = file.circleOfFifthsKeys[String(input.key)] ?? { count: 0 };
      if (existing.lastSessionId === input.sessionId) return file;
      return {
        ...file,
        circleOfFifthsKeys: {
          ...file.circleOfFifthsKeys,
          [String(input.key)]: { count: existing.count + 1, lastPracticedAt: at, lastSessionId: input.sessionId },
        },
        circleOfFifthsLastKey: input.key,
      };
    });
  }

  saveLastResume(target: HarmonyLabResumeTarget): Promise<HarmonyLabFile> {
    return this.mutate((file) => ({ ...file, lastResume: target }));
  }
}

let repository: HarmonyLabRepository | undefined;
export const runtimeHarmonyLabRepository = () => repository ??= new HarmonyLabRepository(isTauri()
  ? new TauriPracticeStorage(undefined, HARMONY_LAB_NAMESPACE)
  : new BrowserPracticeStorage(window.localStorage, HARMONY_LAB_NAMESPACE));

/** The file's drill record, or undefined. */
export function drillRecordOf(file: HarmonyLabFile, unitId: string, drillId: string) {
  return file.units[unitId]?.drills[drillId];
}
