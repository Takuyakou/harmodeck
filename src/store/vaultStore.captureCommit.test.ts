import { assert, test } from "vitest";
import { createVaultStore, VAULT_AUTOSAVE_FAILURE_MESSAGE } from "./vaultStore";
import { BrowserMemoryVaultStorage } from "../storage/browserMemoryVaultStorage";
import { JazzVaultRepository, JAZZ_VAULT_DATA_PATH } from "../storage/jazzVaultStorage";
import { analyzeScenario, p10Scenario } from "../testing/p10SyntheticCapture";
import { buildCorrectionModel } from "../domain/correction/correctionModel";
import { reviewThresholds } from "../domain/correction/reviewThresholds";
import { addNote } from "../domain/correction/edits";
import { buildSaveCandidate } from "../domain/correction/saveCandidate";
import type { VaultFile } from "../domain/types";

class GatedRenameStorage extends BrowserMemoryVaultStorage {
  next?: { entered: () => void; barrier: Promise<void> };
  completed: string[] = [];
  gate() {
    let entered!: () => void, resolve!: () => void, reject!: (err: unknown) => void;
    const whenEntered = new Promise<void>(r => { entered = r; });
    const barrier = new Promise<void>((r, j) => { resolve = r; reject = j; });
    this.next = { entered, barrier };
    return { whenEntered, resolve, reject };
  }
  override async rename(from: string, to: string) {
    if (this.next && to === JAZZ_VAULT_DATA_PATH) {
      const { entered, barrier } = this.next;
      this.next = undefined;
      entered();
      await barrier;
    }
    await super.rename(from, to);
    this.completed.push(to);
  }
}

function makeCorrection() {
  const input = analyzeScenario(p10Scenario("plain-8"));
  const baseline = buildCorrectionModel(input, reviewThresholds);
  const low = addNote(baseline, baseline.cards[0]!.id, 70);
  assert.equal(low.changed, true);
  const high = addNote(low.model, baseline.cards[baseline.cards.length - 1]!.id, 75);
  assert.equal(high.changed, true);
  const full = buildSaveCandidate(high.model, { startBar: 1, endBar: 8 }, input.result.fullTimeline);
  const part = buildSaveCandidate(high.model, { startBar: 1, endBar: 2 }, input.result.fullTimeline);
  if (!full.ok || !part.ok) throw new Error("Invalid synthetic correction model");
  return { input, full, part };
}

async function setup() {
  const storage = new GatedRenameStorage();
  const repository = new JazzVaultRepository(storage);
  const store = createVaultStore({ repository, debounceMs: 60_000 });
  await store.getState().initialize();
  const originalId = store.getState().createIdeaFromDraft({ title: "Existing synthetic entry" });
  assert(originalId);
  await store.getState().flush();
  assert.equal(store.getState().unsaved,false);
  const read = async (): Promise<VaultFile> => JSON.parse(await storage.readText(JAZZ_VAULT_DATA_PATH));
  return { storage, store, originalId, read };
}

const attempt = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const nextAttempt = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
function captureDraft(range:"whole"|"partial", title:string) {
  const { full, part, input }=makeCorrection();
  return {title,progressionBlock:(range==="whole"?full:part).candidate,progressionAnalysis:input.result};
}

test("explicit Capture publishes and acknowledges only after exact successful rename",async()=>{
  const {storage,store,read,originalId}=await setup();
  const operation=storage.gate();
  const save=store.getState().commitCaptureIdea(captureDraft("whole","Capture whole"),attempt);
  await operation.whenEntered;
  assert.deepEqual(store.getState().ideas.map(row=>row.id),[originalId]);
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId]);
  assert.equal(store.getState().saving,true);
  assert.equal(store.getState().unsaved,false);
  operation.resolve();
  const result=await save;
  if (!result.ok) throw new Error(result.message);
  assert.equal(result.ideaId,attempt);
  const row=(await read()).ideas[1]!;
  assert.equal(row.id,attempt);
  assert.equal(row.progressionBlocks?.[0]?.id,result.blockId);
  assert.equal(row.progressionBlocks?.[0]?.endBar,8);
  assert.equal(store.getState().saving,false);
  assert.equal(store.getState().unsaved,false);
  assert.equal((await store.getState().commitCaptureIdea(captureDraft("whole","Stale"),attempt)).ok,false);
  assert.deepEqual((await read()).ideas.map(row=>row.title),["Existing synthetic entry","Capture whole"]);
});

test("rejected Capture never enters later flush; explicit edited retry uses same ID and exact partial payload",async()=>{
  const {storage,store,read,originalId}=await setup();
  const first=storage.gate();
  const promise=store.getState().commitCaptureIdea(captureDraft("whole","Rejected title"),attempt);
  await first.whenEntered;first.reject(new Error("Synthetic write rejection"));
  const result=await promise;
  assert.deepEqual(result,{ok:false,reason:"persistence",message:"Synthetic write rejection"});
  assert.deepEqual(store.getState().ideas.map(row=>row.id),[originalId]);
  assert.equal(store.getState().saving,false);
  assert.equal(store.getState().unsaved,false);
  assert.equal(store.getState().error,undefined);
  const independent=store.getState().createIdeaFromDraft({title:"Later ordinary"});
  await store.getState().flush();
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId,independent]);
  const retry=await store.getState().commitCaptureIdea(captureDraft("partial","Explicit changed retry"),attempt);
  if (!retry.ok) throw new Error(retry.message);
  const rows=(await read()).ideas;
  assert.deepEqual(rows.map(row=>row.id),[originalId,independent,attempt]);
  assert.equal(rows[2]?.title,"Explicit changed retry");
  assert.equal(rows[2]?.progressionBlocks?.[0]?.startBar,1);
  assert.equal(rows[2]?.progressionBlocks?.[0]?.endBar,2);
});

test("ordinary flush failures still go to the shared save error",async()=>{
  const {storage,store}=await setup();
  const ordinary=storage.gate();
  assert(store.getState().createIdeaFromDraft({title:"Synthetic ordinary record"}));
  const pending=store.getState().flush();
  await ordinary.whenEntered;
  ordinary.reject(new Error("Ordinary synthetic write error"));
  await pending;
  // V5.0-REL: the autosave notice is fixed (a file system error can carry a private path); the save stays pending.
  assert.equal(store.getState().error,VAULT_AUTOSAVE_FAILURE_MESSAGE);
  assert.equal(store.getState().unsaved,true);
});

test("explicit Capture waits for older flush; ordinary newer changes survive and share the file-write barrier",async()=>{
  const {storage,store,read,originalId}=await setup();
  const older=storage.gate();
  const prior=store.getState().createIdeaFromDraft({title:"Prior ordinary"});
  const olderFlush=store.getState().flush();await older.whenEntered;
  const pending=store.getState().commitCaptureIdea(captureDraft("whole","Explicit concurrent"),attempt);
  const duplicate=await store.getState().commitCaptureIdea(captureDraft("whole","Duplicate"),attempt);
  assert(!duplicate.ok&&duplicate.reason==="busy");
  const competing=await store.getState().commitCaptureIdea(captureDraft("whole","Another attempt"),nextAttempt);
  assert(!competing.ok&&competing.reason==="busy");
  const explicit=storage.gate();
  older.resolve();await olderFlush;await explicit.whenEntered;
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId,prior]);
  const newer=store.getState().createIdeaFromDraft({title:"Newer ordinary"});
  assert(newer);
  assert(!store.getState().ideas.some(row=>row.id===attempt));
  const after=storage.gate();
  const waiting=store.getState().flush();
  explicit.resolve();assert((await pending).ok);
  await after.whenEntered;
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId,prior,attempt]);
  assert(store.getState().ideas.some(row=>row.id===newer));
  assert.equal(store.getState().unsaved,true);
  after.resolve();await waiting;
  assert.deepEqual(new Set((await read()).ideas.map(row=>row.id)),new Set([originalId,prior,attempt,newer]));
  assert.equal(store.getState().unsaved,false);
});

test("close-style flush joins the explicit outcome and only retries unrelated dirty history",async()=>{
  const {storage,store,read,originalId}=await setup();
  const capture=storage.gate();
  const pending=store.getState().commitCaptureIdea(captureDraft("whole","Save rejected while close is pending"),attempt);
  await capture.whenEntered;
  const newer=store.getState().createIdeaFromDraft({title:"Unrelated edit"});
  assert(newer);
  const next=storage.gate();
  const flush=store.getState().flush();
  capture.reject("Tauri-style string rejection");
  assert.deepEqual(await pending,{ok:false,reason:"persistence",message:"Tauri-style string rejection"});
  await next.whenEntered;
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId]);
  next.resolve();await flush;
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId,newer]);
  assert(!store.getState().saving&&!store.getState().unsaved);
});

test("quarantine is rejected without preflight publication or a rename",async()=>{
  const {storage,store,read,originalId}=await setup();
  const before=storage.completed.length;
  store.setState({quarantine:[{index:0,value:null,issues:[]}]});
  const result=await store.getState().commitCaptureIdea(captureDraft("whole","Cannot save"),attempt);
  assert(!result.ok&&result.reason==="blocked");
  assert.equal(storage.completed.length,before);
  assert.deepEqual((await read()).ideas.map(row=>row.id),[originalId]);
});

test("explicit overwrite leaves rejected notes and metadata out of all ordinary writes, then retries the same block",async()=>{
  const {storage,store,read}=await setup();
  const entry=await store.getState().commitCaptureIdea(captureDraft("partial","Synthetic progression"),attempt);
  assert(entry.ok);
  const find=(vault:Pick<VaultFile,"ideas">)=>vault.ideas.find(i=>i.id===entry.ideaId)!.progressionBlocks!.find(b=>b.id===entry.blockId)!;
  const base=find(store.getState());
  const persistedBase=find(await read());
  const plannedChords=base.chords.map((chord,index)=>index===0?{...chord,durationBeats:chord.durationBeats/2}:chord);
  const patch={memo:"Explicit synthetic edit",chords:plannedChords};
  const gate=storage.gate();
  const pending=store.getState().commitProgressionOverwrite(entry.ideaId,entry.blockId,base,patch);
  await Promise.race([gate.whenEntered,pending.then(result=>{throw new Error(JSON.stringify(result));})]);
  assert.deepEqual(find(store.getState()),base);
  assert.deepEqual(find(await read()),persistedBase);
  assert.equal(await store.getState().commitProgressionOverwrite(entry.ideaId,entry.blockId,base,patch).then(x=>x.ok),false);
  assert.equal(store.getState().updateProgressionBlock(entry.ideaId,entry.blockId,{memo:"Conflicting in-flight request"}),false);
  assert.equal(store.getState().updateProgressionBlock(entry.ideaId,entry.blockId,{pinned:true}),true);
  const later=store.getState().createIdeaFromDraft({title:"Other local edit"});
  assert(later);
  gate.reject(new Error("Controlled final rename rejection"));
  assert.deepEqual(await pending,{ok:false,message:"Controlled final rename rejection"});
  await store.getState().flush();
  const afterFailure=find(await read());
  assert.equal(afterFailure.memo,base.memo);
  assert.deepEqual(afterFailure.chords,base.chords);
  assert.equal(afterFailure.pinned,true);
  assert((await read()).ideas.some(i=>i.id===later));
  const retry=await store.getState().commitProgressionOverwrite(entry.ideaId,entry.blockId,base,patch);
  assert(retry.ok);
  const persisted=find(await read());
  assert.equal(persisted.id,retry.block.id);
  assert.equal(persisted.memo,retry.block.memo);
  assert.deepEqual(persisted.chords,retry.block.chords);
  assert.equal(persisted.updatedAt,retry.block.updatedAt);
  assert(Number.isFinite(Date.parse(persisted.updatedAt!)));
  assert.equal(persisted.id,base.id);
  assert.equal(persisted.memo,patch.memo);
  assert.equal(persisted.chords[0]!.durationBeats,plannedChords[0]!.durationBeats);
  assert.equal(persisted.pinned,true);
  assert.equal((await read()).ideas.filter(i=>i.id===entry.ideaId).length,1);
  assert((await read()).ideas.some(i=>i.id===later));
  assert.equal(store.getState().unsaved,false);
  const fresh=createVaultStore({repository:new JazzVaultRepository(storage)});
  await fresh.getState().initialize();
  const reloaded=find(fresh.getState());
  assert.equal(reloaded.id,base.id);
  assert.equal(reloaded.memo,patch.memo);
  assert.deepEqual(reloaded.chords,persisted.chords);
});

test("acknowledged overwrite merges a folder or star changed during the write without losing either revision",async()=>{
  const {storage,store,read}=await setup();
  const entry=await store.getState().commitCaptureIdea(captureDraft("whole","Synthetic progression"),attempt);
  assert(entry.ok);
  const find=(vault:Pick<VaultFile,"ideas">)=>vault.ideas.find(i=>i.id===entry.ideaId)!.progressionBlocks!.find(b=>b.id===entry.blockId)!;
  const base=find(await read());
  const folder=store.getState().createFolder("Synthetic folder");
  assert(folder.ok);
  const gate=storage.gate();
  const pending=store.getState().commitProgressionOverwrite(entry.ideaId,entry.blockId,base,{memo:"Only explicit content"});
  await gate.whenEntered;
  assert(store.getState().moveProgressionToFolder(entry.ideaId,entry.blockId,folder.id));
  assert(store.getState().updateProgressionBlock(entry.ideaId,entry.blockId,{pinned:true}));
  const queued=storage.gate();
  const ordinary=store.getState().flush();
  gate.resolve();
  const accepted=await pending;
  assert(accepted.ok);
  await queued.whenEntered;
  assert.equal(find(await read()).memo,"Only explicit content");
  assert.equal(find(store.getState()).folderId,folder.id);
  assert.equal(accepted.block.pinned,true);
  assert.equal(store.getState().unsaved,true);
  queued.resolve();await ordinary;
  assert.equal(find(await read()).memo,"Only explicit content");
  assert.equal(find(await read()).folderId,folder.id);
  assert.equal(find(await read()).pinned,true);
  assert.equal(store.getState().unsaved,false);
  const conflict=await store.getState().commitProgressionOverwrite(entry.ideaId,entry.blockId,base,{memo:"Stale editor"});
  assert(!conflict.ok);
  assert.equal(find(await read()).memo,"Only explicit content");
});
