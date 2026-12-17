import { writeMidi, type MidiData, type MidiEvent } from "midi-file";
import { it,expect,vi } from "vitest";
import { readBoundedMidiPath } from "../../storage/boundedMidiReader";
vi.mock("../../storage/boundedMidiReader",()=>({readBoundedMidiPath:vi.fn()}));
import { assign, decode, loadFiles, startAt, suggest } from "./library";
const end:MidiEvent = {deltaTime:0,type:"endOfTrack",meta:true};
const note:MidiEvent[]=[{type:"noteOn",noteNumber:64,velocity:80,channel:0,deltaTime:240},
  {type:"noteOff",noteNumber:64,channel:0,velocity:0,deltaTime:120}];
const bytes=(events:MidiEvent[],format:0|1|2=0) => new Uint8Array(writeMidi({
  header:{format,numTracks:1,ticksPerBeat:480}, tracks:[events],
} as MidiData));
const meter:MidiEvent={type:"timeSignature",meta:true,numerator:6,denominator:8,metronome:24,thirtyseconds:8,deltaTime:0};
it("accepts PPQ, preserves tempo events and assigns single-track parts without changing the source",()=>{
  const source=decode(bytes([meter,...note,{type:"setTempo",meta:true,deltaTime:0,microsecondsPerBeat:600000},end]),"曲","1");
  expect(source.tempos).toEqual([{t:0,bpm:120},{t:1.5,bpm:100}]);
  const s=assign(source,suggest(source));
  expect(s.notes[0]).toMatchObject({h:"r",t:1,d:.5});expect(startAt(s)).toMatchObject({start:0,end:6});
  expect(assign(source,{roles:["l"],split:60}).notes[0].h).toBe("l");
  expect(s.notes[0].h).toBe("r");
});
it("rejects malformed, unsupported, truncated, empty and changing-meter files",()=>{
  for(const data of [new Uint8Array([1,2]),bytes([end]),bytes([...note,end],2),
    bytes([...note,end]).slice(0,-2),bytes([...note,meter,end]),bytes([...note])]) {
    expect(()=>decode(data,"曲","1")).toThrow();
  }
});
it("cancel is inert and multiple or oversized inputs fail before reading",async()=>{
  expect(await loadFiles([])).toBeUndefined();
  const big={size:16*1024*1024+1} as File;
  await expect(loadFiles([big,big])).rejects.toThrow("1曲");
  await expect(loadFiles([big])).rejects.toThrow("16 MB");
});
it("keeps the assignment identity across persisted property order",()=>{
  const source=decode(bytes([...note,end]),"曲","2");
  const a=suggest(source);
  expect(assign(source,a).assignment).toBe(assign(source,{roles:a.roles,split:a.split}).assignment);
});

it("does not silently invent a note end or change a zero-length note",()=>{
  expect(()=>decode(bytes([note[0],end]),"曲","3")).toThrow("離鍵");
  expect(()=>decode(bytes([note[0],{...note[1],deltaTime:0},end]),"曲","4")).toThrow("長さ");
});

it("uses the bounded reader for a single dropped path and preserves the picker identity",async()=>{
  const data=bytes([...note,end]);
  const read=vi.mocked(readBoundedMidiPath).mockResolvedValue(data);
  await expect(loadFiles(["test.txt"])).rejects.toThrow(".mid");
  await expect(loadFiles(["a.mid","b.mid"])).rejects.toThrow("1曲");
  expect(read).not.toHaveBeenCalled();
  const picked=await loadFiles([{name:"夜.mid",size:data.length,arrayBuffer:async()=>data.buffer} as File]);
  const path="synthetic\\夜.MIDI";
  const dropped=await loadFiles([path]);
  expect(read).toHaveBeenCalledWith(path);
  expect(dropped?.title).toBe("夜");
  expect(dropped).toEqual(picked);
  read.mockRejectedValueOnce(new Error("synthetic private path"));
  await expect(loadFiles([path])).rejects.toThrow(/^MIDIを読み込めませんでした。ファイルを確認してください。$/);
});
