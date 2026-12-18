/** P27-01: the Harmony Lab's own file (namespace `harmony-lab`), never the Vault or the Dojo record. */
import { isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { applyLap, delayTestOpen, drillState, freePracticedToday, sameDayKeys, type HarmonyLapInput } from "./progress";
import { BrowserPracticeStorage, TauriPracticeStorage } from "../../features/bass-practice/infra/repository/practiceStorage";
import type { PracticeStorage, PracticeStoredDocument } from "../../features/bass-practice/infra/repository/practiceRepository";
import {
  HARMONY_LAB_APP, HARMONY_LAB_NAMESPACE, emptyHarmonyLabFile,
  type HarmonyKey, type HarmonyLabDrillRecord, type HarmonyLabFile, type HarmonyLabResumeTarget,
} from "./types";

const keySchema = z.number().int().min(0).max(11);

/** The v1 record, kept byte-for-byte so a v4.1 file still reads. */
const drillRecordSchemaV1 = z.object({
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
const unitsSchemaV1 = z.record(z.string().min(1).max(80), z.object({ drills: z.record(z.string().min(1).max(80), drillRecordSchemaV1) }).strict());

/** V420: the record v2 adds the new learning-flow fields; the v1 keys stay as recorded history. */
export const drillRecordSchema = z.object({
  guidedDoneKeys: z.array(keySchema),
  recallDoneKeys: z.array(keySchema),
  lastKey: keySchema.optional(),
  lastMode: z.enum(["guided", "recall"]).optional(),
  lastPracticedAt: z.string().datetime().optional(),
  passes: z.array(z.object({
    key: keySchema, at: z.string().datetime(), kind: z.enum(["same-day", "delay", "review", "check"]),
  }).strict()),
  sameDayCompletedAt: z.string().datetime().optional(),
  delayFrom: z.string().datetime().optional(),
  delayKey: keySchema.optional(),
  masteredAt: z.string().datetime().optional(),
  checkedAt: z.string().datetime().optional(),
  review: z.object({ key: keySchema, since: z.string().datetime() }).strict().optional(),
  freePracticedAt: z.string().datetime().optional(),
}).strict();

export const harmonyLabFileSchemaV1 = z.object({
  app: z.literal(HARMONY_LAB_APP),
  fileVersion: z.literal(1),
  version: z.literal(1),
  contentVersion: z.literal(1),
  revision: z.number().int().positive(),
  units: unitsSchemaV1,
  circleOfFifthsKeys: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), cofRecordSchema),
  circleOfFifthsLastKey: keySchema.optional(),
  lastResume: resumeSchema.optional(),
}).strict();

export const harmonyLabFileSchemaV2 = z.object({
  app: z.literal(HARMONY_LAB_APP),
  fileVersion: z.literal(2),
  version: z.literal(1),
  contentVersion: z.literal(1),
  revision: z.number().int().positive(),
  units: z.record(z.string().min(1).max(80), z.object({ drills: z.record(z.string().min(1).max(80), drillRecordSchema) }).strict()),
  circleOfFifthsKeys: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), cofRecordSchema),
  circleOfFifthsLastKey: keySchema.optional(),
  lastResume: resumeSchema.optional(),
}).strict();

/** V440: fileVersion 3 adds the 10-triad warm-up's records; everything else stays byte-compatible. */
export const harmonyLabFileSchema = z.object({
  app: z.literal(HARMONY_LAB_APP),
  fileVersion: z.literal(3),
  version: z.literal(1),
  contentVersion: z.literal(1),
  revision: z.number().int().positive(),
  units: z.record(z.string().min(1).max(80), z.object({ drills: z.record(z.string().min(1).max(80), drillRecordSchema) }).strict()),
  circleOfFifthsKeys: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), cofRecordSchema),
  circleOfFifthsLastKey: keySchema.optional(),
  tenTriadKeys: z.record(z.string().regex(/^(?:[0-9]|1[01])$/), cofRecordSchema),
  tenTriadLastKey: keySchema.optional(),
  loop24Keys: z.record(z.string().regex(/^(?:[0-9]|1[01]):(?:major|minor)$/), cofRecordSchema).default({}),
  loop24LastKeyId: z.string().regex(/^(?:[0-9]|1[01]):(?:major|minor)$/).optional(),
  lastResume: resumeSchema.optional(),
}).strict();

export type HarmonyLabFileV1 = z.infer<typeof harmonyLabFileSchemaV1>;

/** 1-2: a v1 file reads as v2 without dropping what it knew; every drill gains an empty `passes`. */
export function migrateHarmonyLabV1(file: HarmonyLabFileV1): HarmonyLabFile {
  const units: Record<string, { drills: Record<string, HarmonyLabDrillRecord> }> = {};
  for (const [unitId, unit] of Object.entries(file.units)) {
    const drills: Record<string, HarmonyLabDrillRecord> = {};
    for (const [drillId, record] of Object.entries(unit.drills)) {
      drills[drillId] = {
        guidedDoneKeys: record.guidedDoneKeys as readonly HarmonyKey[],
        recallDoneKeys: record.recallDoneKeys as readonly HarmonyKey[],
        ...(record.lastKey === undefined ? {} : { lastKey: record.lastKey as HarmonyKey }),
        ...(record.lastMode === undefined ? {} : { lastMode: record.lastMode }),
        ...(record.lastPracticedAt === undefined ? {} : { lastPracticedAt: record.lastPracticedAt }),
        passes: [],
      };
    }
    units[unitId] = { drills };
  }
  return {
    app: file.app,
    fileVersion: 3,
    version: 1,
    contentVersion: 1,
    revision: file.revision,
    units,
    circleOfFifthsKeys: file.circleOfFifthsKeys,
    ...(file.circleOfFifthsLastKey === undefined ? {} : { circleOfFifthsLastKey: file.circleOfFifthsLastKey as HarmonyKey }),
    tenTriadKeys: {},
    loop24Keys: {},
    ...(file.lastResume === undefined ? {} : { lastResume: file.lastResume as HarmonyLabResumeTarget }),
  };
}

export type ParseHarmonyLab = { ok: true; file: HarmonyLabFile } | { ok: false; error: "not-json" | "future-version" | "invalid-shape" };

export function parseHarmonyLab(raw: string): ParseHarmonyLab {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { ok: false, error: "not-json" }; }
  if (!value || typeof value !== "object") return { ok: false, error: "invalid-shape" };
  const envelope = value as { fileVersion?: unknown; version?: unknown; contentVersion?: unknown };
  // V5.0.1 review D4-M01: a newer contentVersion is a future file too, not a broken one to replace from a backup.
  if ((typeof envelope.fileVersion === "number" && envelope.fileVersion > 3)
    || (typeof envelope.version === "number" && envelope.version > 1)
    || (typeof envelope.contentVersion === "number" && envelope.contentVersion > 1)) return { ok: false, error: "future-version" };
  if (envelope.fileVersion === 1) {
    const parsed = harmonyLabFileSchemaV1.safeParse(value);
    return parsed.success ? { ok: true, file: migrateHarmonyLabV1(parsed.data) } : { ok: false, error: "invalid-shape" };
  }
  if (envelope.fileVersion === 2) {
    const parsed = harmonyLabFileSchemaV2.safeParse(value);
    if (!parsed.success) return { ok: false, error: "invalid-shape" };
    return { ok: true, file: { ...parsed.data, fileVersion: 3, tenTriadKeys: {}, loop24Keys: {} } as unknown as HarmonyLabFile };
  }
  const parsed = harmonyLabFileSchema.safeParse(value);
  return parsed.success ? { ok: true, file: parsed.data as unknown as HarmonyLabFile } : { ok: false, error: "invalid-shape" };
}

export class HarmonyTestSaveConflict extends Error {}

interface CompletedTestLap {
  readonly unitId: string;
  readonly drillId: string;
  readonly key: HarmonyKey;
  readonly completedAt: string;
  readonly phase: "delay" | "check";
  readonly passed: boolean;
  readonly expectedDelayFrom?: string;
  readonly expectedCheckedAt?: string;
}

const timestampToken = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** Own canonical/backups/CAS; never reads or writes another practice file. */
export class HarmonyLabRepository {
  private current?: PracticeStoredDocument;
  private blocked = true;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: PracticeStorage) {}

  /** review #26: a load waits for the reads and writes before it (two at once restored a broken file twice). */
  load(): Promise<HarmonyLabFile> {
    const result = this.queue.then(() => this.read());
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async read(): Promise<HarmonyLabFile> {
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

  private async persist(file: HarmonyLabFile, prepared?: (next: HarmonyLabFile) => void): Promise<HarmonyLabFile> {
    // V440: another repository instance may have restored the file between the quarantine and this write; read
    // the current revision again so the next revision is always the committed one plus one.
    if (this.current === undefined) this.current = await this.storage.readCommitted();
    const next = harmonyLabFileSchema.parse({ ...file, revision: (this.current?.revision ?? 0) + 1 }) as unknown as HarmonyLabFile;
    prepared?.(next);
    await this.storage.commit(JSON.stringify(next, null, 2) + "\n", timestampToken(), this.current?.revision, this.current?.token);
    this.current = await this.storage.readCommitted();
    return next;
  }

  private mutate(update: (file: HarmonyLabFile) => HarmonyLabFile): Promise<HarmonyLabFile> {
    const result = this.queue.then(async () => {
      const file = await this.read();
      if (this.blocked) throw new Error("和声ラボの記録の復旧が必要です。");
      const next = update(file);
      if (JSON.stringify(file) === JSON.stringify(next)) return file;
      return this.persist(next);
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** V420: one finished lap (see `applyLap`). The record is written as v2 from the next save on. */
  recordLap(input: HarmonyLapInput): Promise<HarmonyLabFile> {
    return this.mutate((file) => applyLap(file, input));
  }

  /** One completed test writes once even if the client initially lost the acknowledgement.
   * Other practice phases still use recordLap, including an actual unfinished test abandonment. */
  prepareCompletedTestLap(input: CompletedTestLap): () => Promise<HarmonyLabFile> {
    const identify = (file: HarmonyLabFile) => drillRecordOf(file, input.unitId, input.drillId);
    let base: { readonly revision: number; readonly record: string } | undefined;
    let receipt: { readonly revision: number; readonly record: string } | undefined;
    const inspect = (committed: PracticeStoredDocument | undefined): HarmonyLabFile => {
      if (!committed) throw new HarmonyTestSaveConflict("確認に使った元の記録が見つかりません。");
      const parsed = parseHarmonyLab(committed.contents);
      if (!parsed.ok) throw new HarmonyTestSaveConflict("テストの記録を確認できません。");
      return parsed.file;
    };
    const matches = (file: HarmonyLabFile): boolean =>
      receipt !== undefined && file.revision >= receipt.revision && JSON.stringify(identify(file)) === receipt.record;
    return () => {
      const result = this.queue.then(async () => {
        const committed = await this.storage.readCommitted();
        const file = inspect(committed);
        // The prior request might have committed even though it could not read its acknowledgement.
        // Comparing its actual projected record also allows changes to other drills in the meantime.
        if (matches(file)) return file;
        const record = identify(file);
        const at = Date.parse(input.completedAt);
        if (!record || !Number.isFinite(at) || record.review) throw new HarmonyTestSaveConflict("このテストの予定が変わりました。");
        const eligible = input.phase === "delay"
          ? record.delayFrom !== undefined && record.delayKey === input.key &&
            (input.expectedDelayFrom === undefined || record.delayFrom === input.expectedDelayFrom) && delayTestOpen(record, at)
          : (input.expectedCheckedAt === undefined || (record.checkedAt ?? record.masteredAt) === input.expectedCheckedAt) &&
            drillState(record, at, sameDayKeys(input.unitId, input.drillId)).id === "mastered" && !freePracticedToday(record, at);
        if (!eligible) throw new HarmonyTestSaveConflict("このテストの予定が変わりました。");
        const recordBytes = JSON.stringify(record);
        if (base && (file.revision < base.revision || base.record !== recordBytes)) {
          throw new HarmonyTestSaveConflict("この小課題の記録が更新されました。");
        }
        base ??= { revision: file.revision, record: recordBytes };
        this.current = committed;
        await this.persist(applyLap(file, {
          unitId: input.unitId, drillId: input.drillId, key: input.key,
          phase: input.phase, mode: "recall", passed: input.passed, completedAt: input.completedAt,
        }), (next) => {
          const outcome = identify(next);
          if (!outcome) throw new HarmonyTestSaveConflict("テストの結果を確認できません。");
          receipt = { revision: next.revision, record: JSON.stringify(outcome) };
        });
        const verified = inspect(this.current);
        if (!matches(verified)) throw new HarmonyTestSaveConflict("保存したテストの結果を確認できません。");
        return verified;
      });
      this.queue = result.catch(() => undefined);
      return result;
    };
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

  /** V440: one counted 10-triad pass per session; the same sessionId sent twice is a no-op. */
  /** V440-U2: one counted key of the loop per session; the same key+session is a no-op. */
  recordLoop24KeyCompletion(input: { readonly keyId: string; readonly sessionId: string; readonly completedAt?: string }): Promise<HarmonyLabFile> {
    return this.mutate((file) => {
      const at = input.completedAt ?? new Date().toISOString();
      const existing = file.loop24Keys[input.keyId] ?? { count: 0 };
      if (existing.lastSessionId === input.sessionId) return file;
      return {
        ...file,
        loop24Keys: {
          ...file.loop24Keys,
          [input.keyId]: { count: existing.count + 1, lastPracticedAt: at, lastSessionId: input.sessionId },
        },
        loop24LastKeyId: input.keyId as HarmonyLabFile["loop24LastKeyId"],
      };
    });
  }

  recordTenTriadCompletion(input: { readonly key: HarmonyKey; readonly sessionId: string; readonly completedAt?: string }): Promise<HarmonyLabFile> {
    return this.mutate((file) => {
      const at = input.completedAt ?? new Date().toISOString();
      const existing = file.tenTriadKeys[String(input.key)] ?? { count: 0 };
      if (existing.lastSessionId === input.sessionId) return file;
      return {
        ...file,
        tenTriadKeys: {
          ...file.tenTriadKeys,
          [String(input.key)]: { count: existing.count + 1, lastPracticedAt: at, lastSessionId: input.sessionId },
        },
        tenTriadLastKey: input.key,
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
