import { expect, it, vi } from "vitest";
import type { RawLiveMidiEvent } from "../../liveMidi/types";
import type { Session } from "./Session";
import { observeKeyboard, receivedTime } from "./input";
import { SongOutput } from "./output";

const fake=vi.hoisted(()=>({
  now:0, start:vi.fn(), stop:vi.fn(), load:vi.fn(), detach:vi.fn(),
  send:(_: {events:RawLiveMidiEvent[]})=>{void _;},
}));
vi.mock("../../liveMidi/defaultLiveMidiStore",()=>({
  defaultLiveMidiStore:{
    getState:()=>({active:true,status:"connected",selected:{}}),
    subscribe:()=>fake.detach,
  },
}));
vi.mock("../../liveMidi/liveMidiService",()=>({liveMidiService:{
  subscribeBatches:(fn:typeof fake.send)=>{fake.send=fn;return fake.detach;},
}}));
vi.mock("../../audio/audioBuses",()=>({getAppBus:()=>({})}));
vi.mock("../../audio/audibleClock",()=>({immediateAudioTime:()=>fake.now,audibleDelaySecondsFor:()=>0}));
vi.mock("../../audio/chordPreview",()=>({}));
vi.mock("../../audio/monitorLevel",()=>({loadMonitorSampleBank:fake.load}));
vi.mock("tone",()=>({
  start:async()=>{},
  ToneBufferSource:class {
    start=fake.start;
    stop=fake.stop;
    connect(){return this;}
  },
}));

it("uses the bridge's distinct channel field and physical release, not sounding CC64 notes",()=>{
  const held=new Set<number>();
  const down=vi.fn((n:number)=>held.add(n));
  const remove=observeKeyboard({held,down} as unknown as Session,()=>false,()=>{});
  const emit=(status:number,channel=0,data1=64,data2=90)=>fake.send({events:[{status,channel,data1,data2,timestampMs:0}]});
  emit(144,3);emit(144,3);emit(128,0);
  expect(held.has(64)).toBe(true);
  emit(176,3);emit(144,3,64,0);
  expect(held.has(64)).toBe(false);
  emit(144,3);emit(176,3,123,0);
  expect(held.size).toBe(0);
  expect(down).toHaveBeenCalledTimes(2);
  expect(receivedTime(9950,100,10000)).toBe(50);
  expect(receivedTime(undefined,100,10000)).toBe(100);
  remove();
  expect(fake.detach).toHaveBeenCalledTimes(2);
});
it("a cold bank never replays a released PC key, stale accompaniment or cancelled work",async()=>{
  let ready!:()=>void;
  const bank=new Map([[0,new Map([[64,{}]])]]);
  fake.load.mockReturnValueOnce(new Promise(resolve=>{ready=()=>resolve(bank);}));
  const failed=vi.fn();
  const out=new SongOutput("piano",failed);
  out.key(64,true);
  out.note(48,.7,.5,0);
  fake.now=.05;
  out.key(64,false);
  fake.now=.68;ready();
  await Promise.resolve();await Promise.resolve();
  expect(fake.start).not.toHaveBeenCalled();
  out.key(64,true);out.stop();
  await Promise.resolve();
  expect(fake.start).not.toHaveBeenCalled();
  out.key(64,true);
  await Promise.resolve();
  expect(fake.start).toHaveBeenCalledTimes(1);
  out.key(64,false);
  expect(fake.stop).toHaveBeenCalledTimes(1);
  expect(failed).not.toHaveBeenCalled();
});
it("ensures a delayed real bank and audio context resolve before an intro can be scheduled",async()=>{
  fake.now=0;
  fake.start.mockClear();
  let ready!:()=>void;
  const bank=new Map([[0,new Map([[64,{}]])]]);
  fake.load.mockReturnValueOnce(new Promise(resolve=>{ready=()=>resolve(bank);}));
  const out=new SongOutput("piano",vi.fn());
  const stale=out.ready();
  out.stop();
  const active=out.ready();
  fake.now=.68; ready();
  expect(await stale).toBe(false);
  expect(await active).toBe(true);
  expect(out.ready()).toBeUndefined();
  out.note(64,.35,.6,0);
  out.note(48,.52,.7,0);
  await Promise.resolve();
  expect(fake.start).toHaveBeenCalledTimes(2);
  expect(fake.start.mock.calls[0][0]).toBeCloseTo(.68,6);
});
