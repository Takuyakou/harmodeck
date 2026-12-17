import { describe, expect, it } from "vitest";
import { createEmptyVault } from "../domain/repository";
import { appCopy } from "../i18n";
import { BrowserMemoryVaultStorage } from "../storage/browserMemoryVaultStorage";
import { JazzVaultRepository, JAZZ_VAULT_DATA_PATH } from "../storage/jazzVaultStorage";
import { createVaultStore } from "./vaultStore";

describe("JSON import error presentation", () => {
  it.each(["merge", "replace"] as const)("shows only a safe %s failure, leaving the original untouched before a valid retry", async mode => {
    const storage = new BrowserMemoryVaultStorage();
    const old = createEmptyVault();
    const before = JSON.stringify(old);
    await storage.writeText(JAZZ_VAULT_DATA_PATH, before);
    const bad = "/synthetic-private-path/import-fragment.json";
    const marker = 'SYNTHETIC_INPUT_FRAGMENT_NO_DISPLAY';
    const malformed = `{"app": "${marker}",`;
    await storage.writeText(bad, malformed);
    const good = "synthetic-valid.json";
    await storage.writeText(good, JSON.stringify({ ...old, settings: { ...old.settings, showRomanNumerals: false, monthlyGoal: 3 } }));
    const store = createVaultStore({ repository: new JazzVaultRepository(storage) });
    await store.getState().initialize();
    const { settings, vaultEpoch } = store.getState();
    const errors: string[] = [];
    const unlisten = store.subscribe(({ error }) => { if (error) errors.push(error); });
    expect(await store.getState().importVault(bad, mode)).toBe(false);
    expect(store.getState()).toMatchObject({ loadStatus: "ready", error: appCopy.ja.settingsUi.importFailed, settings, vaultEpoch });
    expect(errors).toEqual([appCopy.ja.settingsUi.importFailed]);
    expect(await storage.readText(JAZZ_VAULT_DATA_PATH)).toBe(before);
    expect(await storage.readText(bad)).toBe(malformed);
    expect(await storage.exists(JAZZ_VAULT_DATA_PATH + ".tmp")).toBe(false);
    expect(await store.getState().importVault(good, mode)).toBe(true);
    expect(store.getState().error).toBeUndefined();
    expect(store.getState().vaultEpoch).toBe(vaultEpoch + 1);
    const saved = JSON.parse(await storage.readText(JAZZ_VAULT_DATA_PATH));
    expect(saved.settings).toBeDefined();
    if (mode === "replace") expect(saved.settings.monthlyGoal).toBe(3);
    unlisten();
  });
});
