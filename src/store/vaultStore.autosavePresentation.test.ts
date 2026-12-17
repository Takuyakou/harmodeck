import { expect, it } from "vitest";
import { createEmptyVault } from "../domain/repository";
import { BrowserMemoryVaultStorage } from "../storage/browserMemoryVaultStorage";
import { JazzVaultRepository, JAZZ_VAULT_DATA_PATH } from "../storage/jazzVaultStorage";
import { createVaultStore, VAULT_AUTOSAVE_FAILURE_MESSAGE } from "./vaultStore";

it("publishes no write exception, keeps committed settings on failure, and retries the same in-memory choice once", async () => {
  class FaultStorage extends BrowserMemoryVaultStorage {
    rejectNextTemporary = false;
    committed = 0;
    async writeText(path: string, contents: string) {
      if (path === JAZZ_VAULT_DATA_PATH + ".tmp" && this.rejectNextTemporary) {
        this.rejectNextTemporary = false;
        throw new Error("SYNTHETIC_TEMP_WRITE_FAILURE /synthetic-private-path/settings.json");
      }
      return super.writeText(path, contents);
    }
    async rename(from: string, to: string) {
      if (from === JAZZ_VAULT_DATA_PATH + ".tmp" && to === JAZZ_VAULT_DATA_PATH) this.committed++;
      return super.rename(from, to);
    }
  }
  const storage = new FaultStorage();
  const old = createEmptyVault();
  const before = JSON.stringify(old);
  await storage.writeText(JAZZ_VAULT_DATA_PATH, before);
  const store = createVaultStore({ repository: new JazzVaultRepository(storage) });
  await store.getState().initialize();
  const errors = new Set<string>();
  const unlisten = store.subscribe(({ error }) => { if (error) errors.add(error); });
  storage.rejectNextTemporary = true;
  store.getState().setShowRomanNumerals?.(false);
  await store.getState().flush();
  expect(store.getState()).toMatchObject({ loadStatus: "ready", settings: { showRomanNumerals: false }, unsaved: true, saving: false, error: VAULT_AUTOSAVE_FAILURE_MESSAGE });
  expect(await storage.readText(JAZZ_VAULT_DATA_PATH)).toBe(before);
  expect(await storage.exists(JAZZ_VAULT_DATA_PATH + ".tmp")).toBe(false);
  expect(storage.committed).toBe(0);
  expect([...errors]).toEqual([VAULT_AUTOSAVE_FAILURE_MESSAGE]);

  await store.getState().flush();
  expect(store.getState()).toMatchObject({ unsaved: false, saving: false, error: undefined });
  expect(storage.committed).toBe(1);
  const after = JSON.parse(await storage.readText(JAZZ_VAULT_DATA_PATH));
  expect(after.settings).toEqual({ ...old.settings, showRomanNumerals: false });
  expect(after.ideas).toEqual(old.ideas);
  expect(after.folders ?? []).toEqual(old.folders ?? []);
  await store.getState().initialize();
  expect(store.getState().settings.showRomanNumerals).toBe(false);
  expect(storage.committed).toBe(1);
  unlisten();
});
