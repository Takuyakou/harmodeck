import { describe, expect, it } from "vitest";
import { createEmptyVault } from "../domain/repository";
import { BrowserMemoryVaultStorage } from "../storage/browserMemoryVaultStorage";
import { JazzVaultRepository, JAZZ_VAULT_DATA_PATH, JAZZ_VAULT_DIR } from "../storage/jazzVaultStorage";
import { createVaultStore } from "./vaultStore";

const malformedBackup = "data-20261213-0930.json";
const validBackup = "data-20261212-0930.json";
const payloadMarker = "R6_SYNTHETIC_BACKUP_FRAGMENT";
const backupPath = (name: string) => `${JAZZ_VAULT_DIR}/backups/${name}`;

async function fixture(fileVersion = 2) {
  const storage = new BrowserMemoryVaultStorage();
  const current = JSON.stringify({ ...createEmptyVault(), fileVersion });
  await storage.writeText(JAZZ_VAULT_DATA_PATH, current);
  await storage.writeText(backupPath(malformedBackup), `${payloadMarker} unreadable bytes`);
  await storage.writeText(backupPath(validBackup), JSON.stringify({
    ...createEmptyVault(),
    settings: { monthlyGoal: 1, language: "ja", showRomanNumerals: false },
  }));
  const store = createVaultStore({ repository: new JazzVaultRepository(storage) });
  await store.getState().initialize();
  return { storage, current, store };
}

describe("restore error presentation ownership", () => {
  it("never publishes a Settings-owned diagnostics payload and only commits valid backup bytes", async () => {
    const { storage, current, store } = await fixture();
    const { vaultEpoch, ideas, settings } = store.getState();
    const errors: string[] = [];
    const unlisten = store.subscribe(({ error }) => { if (error) errors.push(error); });
    const inline = { failureOwner: "settings-dialog" } as const;
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await store.getState().restoreBackup(malformedBackup, inline)).toBe(false);
      expect(store.getState()).toMatchObject({ loadStatus: "ready", vaultEpoch, ideas, settings, error: undefined });
      expect(await storage.readText(JAZZ_VAULT_DATA_PATH)).toBe(current);
      expect(await storage.readText(backupPath(malformedBackup))).toBe(`${payloadMarker} unreadable bytes`);
      expect(await storage.exists(`${JAZZ_VAULT_DATA_PATH}.tmp`)).toBe(false);
      expect(errors).toEqual([]);
    }
    expect(await store.getState().restoreBackup(validBackup, inline)).toBe(true);
    expect(store.getState().settings.showRomanNumerals).toBe(false);
    expect(store.getState().vaultEpoch).toBe(vaultEpoch + 1);
    expect(JSON.parse(await storage.readText(JAZZ_VAULT_DATA_PATH)).settings.showRomanNumerals).toBe(false);
    expect(errors).toEqual([]);
    unlisten();
  });

  it("publishes only the fixed default restore message", async () => {
    const { storage, current, store } = await fixture();
    const fixedMessage = "バックアップを復元できませんでした。";
    const errors: string[] = [];
    const unlisten = store.subscribe(({ error }) => { if (error) errors.push(error); });
    expect(await store.getState().restoreBackup(malformedBackup)).toBe(false);
    expect(store.getState().loadStatus).toBe("ready");
    expect(store.getState().error).toBe(fixedMessage);
    expect(errors).toEqual([fixedMessage]);
    expect(await storage.readText(JAZZ_VAULT_DATA_PATH)).toBe(current);
    expect(await storage.readText(backupPath(malformedBackup))).toBe(`${payloadMarker} unreadable bytes`);
    expect(await storage.exists(`${JAZZ_VAULT_DATA_PATH}.tmp`)).toBe(false);
    unlisten();
  });

  // V5.0.1 review D5-H01: this used to restore from the readonly state and fail on the malformed backup. A Deck
  // written by a newer version now refuses every restore before it starts, so its file is never touched.
  it("refuses a restore while a newer-version Deck is open read-only, preserving its file", async () => {
    const { storage, current, store } = await fixture(99);
    expect(store.getState().loadStatus).toBe("readonly");
    const errors: string[] = [];
    const unlisten = store.subscribe(({ error }) => { if (error) errors.push(error); });
    expect(await store.getState().restoreBackup(validBackup)).toBe(false);
    expect(store.getState().loadStatus).toBe("readonly");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("新しい版");
    expect(await storage.readText(JAZZ_VAULT_DATA_PATH)).toBe(current);
    expect(await storage.readText(backupPath(malformedBackup))).toBe(`${payloadMarker} unreadable bytes`);
    expect(await storage.exists(`${JAZZ_VAULT_DATA_PATH}.tmp`)).toBe(false);
    unlisten();
  });
});
