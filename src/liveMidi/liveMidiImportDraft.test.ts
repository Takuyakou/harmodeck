import { assert, test } from "vitest";
import { parseChordLabel } from "../domain/chords";
import { historyToSavedProgressionBlock, liveHistoryKey } from "../domain/liveMidi/historyImport";
import type { LiveChordHistoryEntry } from "../domain/liveMidi";
import type { VaultFile } from "../domain/types";
import { BrowserMemoryVaultStorage } from "../storage/browserMemoryVaultStorage";
import { JazzVaultRepository, JAZZ_VAULT_DATA_PATH } from "../storage/jazzVaultStorage";
import { createVaultStore } from "../store/vaultStore";
import { createLiveMidiImportAttempt, prepareLiveMidiImportDraft } from "./liveMidiImportDraft";

const names = ["Dm7", "G7", "Cmaj7", "Am7"];
const history: LiveChordHistoryEntry[] = names.map((label, i) => ({
  id: String(i), chord: parseChordLabel(label)!, label, notes: [], startedAtMs: i, committedAtMs: i,
}));
const ids = {
  ideaId: "11111111-1111-4111-8111-111111111111",
  blockId: "22222222-2222-4222-8222-222222222222",
  capturedAt: "2026-12-15T12:00:00.000Z",
  eventIds: names.map((_, i) => "33333333-3333-4333-8333-33333333333"+i),
};
const request = { startIndex: 0, endIndex: 4, newIdeaTitle: "  合成 Live MIDI  " };

class OnceDeniedVault extends BrowserMemoryVaultStorage {
  armed = false;
  proposed: VaultFile[] = [];
  override async rename(from: string, to: string) {
    if (this.armed && to === JAZZ_VAULT_DATA_PATH) {
      this.proposed.push(JSON.parse(await this.readText(from)));
      if (this.proposed.length === 1) throw new Error("synthetic canonical rename refusal");
    }
    await super.rename(from, to);
  }
}

test("new Live MIDI keeps legacy metadata and real events, with stable identities on an editable retry", async () => {
  const storage = new OnceDeniedVault();
  const store = createVaultStore({ repository: new JazzVaultRepository(storage), debounceMs: 60_000 });
  await store.getState().initialize();
  const existing = store.getState().createIdeaFromDraft({ title: "Existing synthetic record" });
  assert(existing);
  await store.getState().flush();
  const sourceBytes = await storage.readText(JAZZ_VAULT_DATA_PATH);
  const before: VaultFile = JSON.parse(sourceBytes);

  const initial = prepareLiveMidiImportDraft(history, request, ids);
  assert(initial);
  const key = liveHistoryKey(history, 0, 4);
  const legacyBlock = historyToSavedProgressionBlock(history, 0, 4, { id: ids.blockId, capturedAt: ids.capturedAt })!;
  const block = initial.progressionBlock!;
  assert("capturedAt" in block);
  const { chords, ...metadata } = block;
  const { chords: legacyChords, ...legacyMetadata } = legacyBlock;
  assert.deepEqual(metadata, { ...legacyMetadata, ...(key === undefined ? {} : { detectedKey: key }) });
  assert.equal(initial.key, key);
  assert.equal(initial.bpm, undefined);
  assert.equal(initial.chordMemo, legacyBlock.summaryText);
  assert.deepEqual(chords.map(({eventId: _, ...event}) => event), legacyChords);

  storage.armed = true;
  const failure = await store.getState().commitCaptureIdea(initial, ids.ideaId);
  assert(!failure.ok && failure.reason === "persistence");
  assert.equal(await storage.readText(JAZZ_VAULT_DATA_PATH), sourceBytes);
  assert.deepEqual(store.getState().ideas, before.ideas);
  assert.equal(store.getState().unsaved, false);
  assert.equal(store.getState().error, undefined);
  await store.getState().flush();
  assert.equal(storage.proposed.length, 1);

  const edited = prepareLiveMidiImportDraft(history, { ...request, newIdeaTitle: "変更した名前" }, ids);
  assert(edited);
  const result = await store.getState().commitCaptureIdea(edited, ids.ideaId);
  assert.deepEqual(result, { ok: true, ideaId: ids.ideaId, blockId: ids.blockId });
  const after: VaultFile = JSON.parse(await storage.readText(JAZZ_VAULT_DATA_PATH));
  assert.deepEqual(after.settings, before.settings);
  assert.deepEqual(after.ideas.slice(0,-1), before.ideas);
  assert.equal(after.ideas.filter(idea => idea.id === ids.ideaId).length, 1);
  assert.equal(after.ideas[1]?.title, "変更した名前");
  assert.equal(after.ideas[1]?.key, key);
  assert.equal(after.ideas[1]?.chordMemo, legacyBlock.summaryText);
  assert.deepEqual(after.ideas[1]?.progressionBlocks, [{ ...block, pinned: false, suppressedAutoTags: [] }]);
  const reloaded = createVaultStore({ repository: new JazzVaultRepository(storage) });
  await reloaded.getState().initialize();
  assert.deepEqual(reloaded.getState().ideas, after.ideas);
  assert.deepEqual(reloaded.getState().settings, before.settings);
  assert.equal(storage.proposed.length, 2);
  const again = await store.getState().commitCaptureIdea(edited, ids.ideaId);
  assert(!again.ok && again.reason === "invalid");
  assert.equal(storage.proposed.length, 2);
});

test("invalid, empty, and existing-idea routes do not prepare a silent optimistic write", () => {
  for (const invalid of [{ ideaId: "old-existing" }, { newIdeaTitle: " " }, { startIndex: -1 }, { endIndex: 2.5 }, { endIndex: 9 }]) {
    assert.equal(prepareLiveMidiImportDraft(history, { ...request, ...invalid }, ids), undefined);
  }
  assert.equal(prepareLiveMidiImportDraft([], request, createLiveMidiImportAttempt(0)), undefined);
  const subset = prepareLiveMidiImportDraft(history, { ...request, startIndex: 1, endIndex: 3 }, ids);
  assert.deepEqual(subset?.progressionBlock?.chords.map(c => [c.bar, c.chord.label, c.eventId]), [
    [1, "G7", ids.eventIds[1]], [2, "Cmaj7", ids.eventIds[2]],
  ]);
});
