import { describe, expect, it } from "vitest";
import { HarmonyLabRepository, HarmonyTestSaveConflict, drillRecordOf } from "../records";
import { emptyHarmonyLabFile, type HarmonyLabFile } from "../types";
import { BrowserPracticeStorage } from "../../../features/bass-practice/infra/repository/practiceStorage";

const date = "2026-05-01T12:00:00.000Z";
const completedAt = "2026-05-08T12:00:00.000Z";
const key = 6;
const item = { unitId: "triad-foundation", drillId: "i-iv-i", key, completedAt } as const;
const path = "loop-vault:harmony-lab-v1:data";
const cell = (file: HarmonyLabFile) => drillRecordOf(file,item.unitId,item.drillId)!;
const getGate = () => {
  let open!: () => void;
  const done=new Promise<void>(resolve=>{open=resolve;});
  return {done,open};
};
function setup(phase: "delay"|"check") {
  const initial: HarmonyLabFile = {
    ...emptyHarmonyLabFile(), revision: 5,
    units: { [item.unitId]: { drills: { [item.drillId]: {
      guidedDoneKeys: [], recallDoneKeys: [], passes: [{ key:0, kind:"same-day", at:date }],
      sameDayCompletedAt:date,
      ...(phase==="delay"?{delayFrom:date,delayKey:key}:{masteredAt:date,checkedAt:date}),
    } } } },
  };
  const mem = new Map([[path,JSON.stringify(initial)]]);
  const canonicalWrites: string[]=[];
  let failCommit = false, loseRead = false, nextReadLost = false;
  const storage = new BrowserPracticeStorage({
    getItem(name) {
      if(name===path && nextReadLost){nextReadLost=false;throw new Error("lost readback");}
      return mem.get(name)??null;
    },
    setItem(name,value) {
      if(name===path){
        if(failCommit)throw new Error("refused before canonical write");
        canonicalWrites.push(value);
        if(loseRead){loseRead=false;nextReadLost=true;}
      }
      mem.set(name,value);
    },
    removeItem: name=>{mem.delete(name);},
    key:index=>[...mem.keys()][index]??null,
    get length(){return mem.size;},
  },"harmony-lab");
  const repo=new HarmonyLabRepository(storage);
  return {initial,repo,storage,canonicalWrites, raw:()=>mem.get(path),
    refuse:(state:boolean)=>{failCommit=state;}, loseReadback:()=>{loseRead=true;},
  };
}

describe("a completed Lab test keeps one canonical receipt",()=>{
  it("awaits the real commit before acknowledging or advancing its result",async()=>{
    const f=setup("delay"), seen=getGate(), release=getGate(), commit=f.storage.commit.bind(f.storage);
    f.storage.commit=async (...args)=>{
      seen.open();
      await release.done;
      return commit(...args);
    };
    const before=f.raw();
    let ack=false;
    const save=f.repo.prepareCompletedTestLap({...item,phase:"delay",passed:true,expectedDelayFrom:date});
    const pending=save().then(file=>{ack=true;return file;});
    await seen.done;
    expect(ack).toBe(false);expect(f.raw()).toBe(before);
    release.open();
    const result=await pending;
    expect(ack).toBe(true);
    expect(f.canonicalWrites).toHaveLength(1);
    expect(cell(result).masteredAt).toBe(completedAt);
  });

  it("retries a precommit refusal preserving other progress and the original date of the one new pass",async()=>{
    const f=setup("delay");
    const before=f.raw(), save=f.repo.prepareCompletedTestLap({...item,phase:"delay",passed:true,expectedDelayFrom:date});
    f.refuse(true);
    await expect(save()).rejects.toThrow("refused before");
    expect(f.raw()).toBe(before);
    expect(f.canonicalWrites).toHaveLength(0);
    f.refuse(false);
    await new HarmonyLabRepository(f.storage).recordCofCompletion({key:5,sessionId:"unrelated-peer",completedAt});
    const [result,duplicate]=await Promise.all([save(),save()]);
    expect(duplicate).toEqual(result);
    expect(f.canonicalWrites).toHaveLength(2);
    expect(result.circleOfFifthsKeys["5"]?.count).toBe(1);
    expect(cell(result).passes).toEqual([...cell(f.initial).passes,{key,at:completedAt,kind:"delay"}]);
    expect(cell(result).delayFrom).toBeUndefined();
    expect(cell(result).delayKey).toBeUndefined();
    expect(cell(result).sameDayCompletedAt).toBe(date);
    expect(cell(result).masteredAt).toBe(completedAt);
  });

  for (const passed of [true,false]) {
    it(`acknowledges the same committed Check after lost readback and a peer update, passed=${passed}`,async()=>{
      const f=setup("check");
      const save=f.repo.prepareCompletedTestLap({...item,phase:"check",passed,expectedCheckedAt:date});
      f.loseReadback();
      await expect(save()).rejects.toThrow("lost readback");
      expect(f.canonicalWrites).toHaveLength(1);
      const peer=new HarmonyLabRepository(f.storage);
      const current=await peer.recordCofCompletion({key:6,sessionId:"peer",completedAt});
      const canonical=f.raw();
      expect(await save()).toEqual(current);
      expect(f.canonicalWrites).toHaveLength(2);
      expect(f.raw()).toBe(canonical);
      expect(cell(current).passes.filter(p=>p.kind==="check")).toHaveLength(passed?1:0);
      expect(cell(current).review?.key).toBe(passed?undefined:key);
      expect(cell(current).masteredAt).toBe(date);
      expect(cell(current).checkedAt).toBe(passed?completedAt:date);
    });
  }

  it("does not write or relabel a saved due attempt whose target changed in another repository",async()=>{
    const f=setup("delay");
    const save=f.repo.prepareCompletedTestLap({...item,phase:"delay",passed:true,expectedDelayFrom:date});
    f.refuse(true);
    await expect(save()).rejects.toThrow("refused before");
    f.refuse(false);
    const peer=new HarmonyLabRepository(f.storage);
    await peer.recordLap({...item,phase:"delay",mode:"recall",passed:false});
    const changed=f.raw();
    await expect(save()).rejects.toBeInstanceOf(HarmonyTestSaveConflict);
    expect(f.raw()).toBe(changed);
    expect(f.canonicalWrites).toHaveLength(1);
  });
});
