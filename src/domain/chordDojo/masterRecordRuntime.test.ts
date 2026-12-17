import { expect, it, vi } from 'vitest';
import { emptyMaster } from '../master251/model';
import { DojoRepository, emptyStore, parseDojoStore, type MasterRecordWrite } from './store';
import { MemoryPracticeStorage } from './storage';
import { dojoStore } from './runtime';

const dependencies=vi.hoisted(()=>({repository:vi.fn<()=>DojoRepository>()}));
vi.mock('./store',async original=>({
 ...await original<typeof import('./store')>(),runtimeRepository:dependencies.repository,
}));

function gate(){
 let release!:()=>void;
 const promise=new Promise<void>(r=>{release=r;});
 return {promise,release};
}

it('does not publish a pending lap or let a queued settings save restore the older Master snapshot',async()=>{
 const storage=new MemoryPracticeStorage();
 const initial=emptyStore(new Date('2026-10-01T00:00:00.000Z'));
 initial.master251=emptyMaster();
 storage.committed=JSON.stringify(initial);
 dependencies.repository.mockReturnValue(new DojoRepository(storage));
 await dojoStore.getState().initialize();
 const hold=gate(),entered=gate();
 const write=storage.commit.bind(storage);
 let first=true;
 storage.commit=async(...args)=>{
  if(first){first=false;entered.release();await hold.promise;}
  return write(...args);
 };
 const operation:MasterRecordWrite={kind:'attempt',cell:'A:0',range:'original',mode:'learn',reviewDays:14,attempt:{
  at:'2026-10-02T00:00:00.000Z',ok:true,usedHint:false,bpm:80,
 }};
 const pending=dojoStore.getState().writeMaster(operation);
 await entered.promise;
 expect(dojoStore.getState().file.master251?.cells['A:0']?.attempts).toBe(0);
 const stale=dojoStore.getState().file;
 const settings=dojoStore.getState().save({...stale,settings:{...stale.settings,progBpm:84}});
 hold.release();
 expect(await pending).toBe('saved');
 expect(await settings).toBe(true);
 const actual=parseDojoStore(storage.committed!);
 expect(actual.master251?.cells['A:0']?.attempts).toBe(1);
 expect(actual.master251?.cells['A:0']?.recent[0]?.usedHint).toBe(true);
 expect(actual.settings.progBpm).toBe(84);
 expect(actual.revision).toBe(3);
});

for(const outcome of ['saved','conflict'] as const){
 it(`cannot borrow a fresh CAS token for a stale ordinary Dojo save after a peer and master (${outcome})`,async()=>{
  const storage=new MemoryPracticeStorage();
  const initial=emptyStore(new Date('2026-10-01T00:00:00.000Z'));
  initial.master251=emptyMaster();storage.committed=JSON.stringify(initial);
  const main=new DojoRepository(storage);
  const peer=new DojoRepository(storage);
  const baseline=(await main.load()).file;
  dependencies.repository.mockReturnValue(main);
  dojoStore.setState({file:baseline,ready:true,error:undefined});
  const stale={...baseline,settings:{...baseline.settings,progBpm:74}};
  const current=(await peer.load()).file;
  current.settings.progBpm=123;
  current.shapes['personal:peer-kept']={state:'passed',keys:{},recent:[]};
  if(outcome==='conflict'){
   const other=current.master251!.cells['A:0']!;
   other.lastAt='2026-10-04T00:00:00.000Z';other.attempts=1;other.successes=1;other.status='learning';
   other.recent=[{at:other.lastAt,ok:true,usedHint:true}];
  }
  await peer.save(current);
  const attempt:MasterRecordWrite={kind:'attempt',cell:'A:0',range:'original',mode:'learn',reviewDays:14,
   attempt:{at:'2026-10-02T00:00:00.000Z',ok:true,usedHint:false,bpm:80}};
  expect(await dojoStore.getState().writeMaster(attempt)).toBe(outcome);
  const safeBytes=storage.committed;
  expect(dojoStore.getState().file.settings.progBpm).toBe(123);
  expect(dojoStore.getState().file.shapes['personal:peer-kept']?.state).toBe('passed');
  expect(await dojoStore.getState().save(stale)).toBe(false);
  expect(storage.committed).toBe(safeBytes);
  expect(dojoStore.getState().file.settings.progBpm).toBe(123);
  const loaded=(await new DojoRepository(storage).load()).file;
  const fresh={...loaded,settings:{...loaded.settings,hintSec:7}};
  expect(await dojoStore.getState().save(fresh)).toBe(true);
  const result=(await new DojoRepository(storage).load()).file;
  expect(result.settings).toMatchObject({progBpm:123,hintSec:7});
  expect(result.shapes['personal:peer-kept']?.state).toBe('passed');
  expect(result.master251?.cells['A:0']?.attempts).toBe(1);
  expect(result.master251?.cells['A:0']?.lastAt).toBe(outcome==='saved'?'2026-10-02T00:00:00.000Z':'2026-10-04T00:00:00.000Z');
 });
}

it('requires an actual restart rather than reopening the screen after a same-revision replacement',async()=>{
 const storage=new MemoryPracticeStorage();
 const file=emptyStore(new Date('2026-10-01T00:00:00.000Z'));
 file.master251=emptyMaster();storage.committed=JSON.stringify(file);
 const original=new DojoRepository(storage);
 dependencies.repository.mockReturnValue(original);
 dojoStore.setState({file:(await original.load()).file,ready:true,error:undefined});
 const replaced=structuredClone(file);
 replaced.settings.progBpm=123;
 const existing=replaced.master251!.cells['A:0']!;
 existing.lastAt='2026-10-04T00:00:00.000Z';existing.attempts=1;existing.successes=1;existing.status='learning';
 existing.recent=[{at:existing.lastAt,ok:true,usedHint:true}];
 // An external file replacement kept its old revision; the changed content token is still detected.
 storage.committed=JSON.stringify(replaced);
 const operation:MasterRecordWrite={kind:'attempt',cell:'A:0',range:'original',mode:'learn',reviewDays:14,
  attempt:{at:'2026-10-02T00:00:00.000Z',ok:true,usedHint:false,bpm:80}};
 expect(await dojoStore.getState().writeMaster(operation)).toBe('conflict');
 const current=dojoStore.getState().file;
 expect(current.settings.progBpm).toBe(123);
 expect(await dojoStore.getState().save({...current,settings:{...current.settings,hintSec:8}})).toBe(false);
 expect(dojoStore.getState().error).toContain('アプリを再起動');
 expect(parseDojoStore(storage.committed!).settings.hintSec).toBe(5);
 const restarted=new DojoRepository(storage);
 dependencies.repository.mockReturnValue(restarted);
 const fresh=(await restarted.load()).file;
 dojoStore.setState({file:fresh,ready:true,error:undefined});
 expect(await dojoStore.getState().save({...fresh,settings:{...fresh.settings,hintSec:8}})).toBe(true);
 const saved=parseDojoStore(storage.committed!);
 expect(saved.settings).toMatchObject({progBpm:123,hintSec:8});
 expect(saved.master251?.cells['A:0']?.attempts).toBe(1);
});
