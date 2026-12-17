import { describe, expect, it } from 'vitest';
import { MemoryPracticeStorage } from './storage';
import { emptyMaster } from '../master251/model';
import { DojoRepository, MasterRecordConflict, emptyStore, parseDojoStore, type MasterRecordWrite } from './store';

const earlier='2026-11-01T12:00:00.000Z';
const attemptAt='2026-11-07T12:00:00.000Z';
type Write=Extract<MasterRecordWrite,{kind:'attempt'}>;
const operation:Write={kind:'attempt',cell:'A:0',range:'original',mode:'tempo',reviewDays:14,
 attempt:{at:attemptAt,bpm:80,usedHint:false,ok:true,recallSec:0.75}};

function gate(){
 let release!:()=>void;
 const promise=new Promise<void>(r=>{release=r;});
 return {promise,release};
}

class ControlledStorage extends MemoryPracticeStorage {
 entered=gate();
 allowCommit?:ReturnType<typeof gate>;
 loseAck=false;
 failRead=false;
 override async commit(...args:Parameters<MemoryPracticeStorage['commit']>){
  if(this.allowCommit){
   this.entered.release();
   await this.allowCommit.promise;
  }
  const revision=await super.commit(...args);
  if(this.loseAck)this.failRead=true;
  return revision;
 }
 override async readCommitted(){
  if(this.failRead){
   this.failRead=false;
   throw new Error('committed but could not read acknowledgement');
  }
  return super.readCommitted();
 }
}

function initial(){
 const f=emptyStore(new Date(earlier));
 f.master251=emptyMaster();
 f.master251.cells['A:0']={...f.master251.cells['A:0']!, status:'passed',currentBpm:80,learnedAt:earlier,
  attempts:1,successes:1,lastAt:earlier,recent:[{at:earlier,usedHint:false,ok:true,recallSec:0.5}]};
 f.master251.cells['B:0']={...f.master251.cells['B:0']!,status:'learning',attempts:1,successes:1,lastAt:earlier,
  recent:[{at:earlier,usedHint:true,ok:true}]};
 f.master251.selectedRange='octave-down';
 f.master251.octaveDown=emptyMaster();
 return f;
}

async function setup(){
 const storage=new ControlledStorage();
 storage.committed=JSON.stringify(initial());
 const repo=new DojoRepository(storage);
 await repo.load();
 return {storage,repo};
}

const stored=(storage:ControlledStorage)=>parseDojoStore(storage.committed!);
const records=(storage:ControlledStorage)=>stored(storage).master251!.cells['A:0']!.attempts;

describe('durable one-lap commitment',()=>{
 it('does not acknowledge or change canonical bytes while the real repository commit is held',async()=>{
  const {storage,repo}=await setup();
  const before=storage.committed;
  storage.allowCommit=gate();
  let answered=false;
  const saving=repo.writeMaster(operation).then(file=>{answered=true;return file;});
  await storage.entered.promise;
  expect(answered).toBe(false);expect(storage.committed).toBe(before);
  storage.allowCommit.release();
  expect((await saving).file.master251?.cells['A:0']?.attempts).toBe(2);
  expect(answered).toBe(true);expect(records(storage)).toBe(2);
 });

 it('retries the same rejected attempt once, merging concurrent settings and untouched cell/register history',async()=>{
  const {storage,repo}=await setup();
  const before=storage.committed;
  storage.failCommit=true;
  await expect(repo.writeMaster(operation)).rejects.toThrow('injected write failure');
  expect(storage.committed).toBe(before);
  storage.failCommit=false;
  const peer=new DojoRepository(storage);
  const peerFile=(await peer.load()).file;
  peerFile.settings.progBpm=123;
  await peer.save(peerFile);
  const {file:saved}=await repo.writeMaster(operation);
  expect(saved.settings.progBpm).toBe(123);
  expect(saved.master251?.selectedRange).toBe('octave-down');
  expect(saved.master251?.octaveDown).toEqual(peerFile.master251?.octaveDown);
  expect(saved.master251?.cells['B:0']).toEqual(peerFile.master251?.cells['B:0']);
  expect(saved.master251?.cells['A:0']?.recent).toEqual([peerFile.master251!.cells['A:0']!.recent[0],operation.attempt]);
  const after=storage.committed;
  await repo.writeMaster(operation);
  expect(storage.committed).toBe(after);
  expect(records(storage)).toBe(2);
 });

 it('returns the existing receipt after a physical commit with lost readback, without another write',async()=>{
  const {storage,repo}=await setup();
  storage.loseAck=true;
  await expect(repo.writeMaster(operation)).rejects.toThrow('could not read acknowledgement');
  const committed=storage.committed;
  expect(records(storage)).toBe(2);
  const commitCount=storage.operations.filter(x=>x==='rename').length;
  storage.loseAck=false;
  expect((await repo.writeMaster(operation)).file.master251?.cells['A:0']?.attempts).toBe(2);
  expect(storage.committed).toBe(committed);
  expect(storage.operations.filter(x=>x==='rename')).toHaveLength(commitCount);
 });

 it('does not retry an ambiguous historical attempt after that cell advances and its exact signature is missing',async()=>{
  const {storage,repo}=await setup();
  const next={...operation,attempt:{...operation.attempt,at:'2026-11-09T12:00:00.000Z'}};
  await repo.writeMaster(next);
  const committed=storage.committed;
  await expect(repo.writeMaster(operation)).rejects.toBeInstanceOf(MasterRecordConflict);
  expect(storage.committed).toBe(committed);
  expect(records(storage)).toBe(2);
 });
});
