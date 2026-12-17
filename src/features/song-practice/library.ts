import { parseMidi } from "midi-file";
import { readBoundedMidiPath } from "../../storage/boundedMidiReader";
import { z } from "zod";
import { parseRawSmf } from "../../domain/midi/rawSmf";
import { assertMidiByteLength, IntakeBudgetError, MIDI_INTAKE_LIMITS } from "../../security/intakeBudgets";
import { hands, type Passage, type Song } from "./score";
import { initialPlan, recordKey, type Plan } from "./Session";

const positive = z.number().positive();
const sourceSchema = z.object({
  id:z.string(),title:z.string().max(120),m:z.int().min(1).max(12),denominator:z.literal([2,4,8,16]),
  bars:z.int().positive().max(400001),
  tempos:z.array(z.object({t:z.number().nonnegative(),bpm:positive.max(600)})).min(1),
  tracks:z.array(z.object({
    label:z.string(),notes:z.array(z.object({
      k:z.int().min(21).max(108),t:z.number().nonnegative(),d:positive,v:positive.max(1),
    })).min(1).max(MIDI_INTAKE_LIMITS.maxNotes),
  })).min(1).max(MIDI_INTAKE_LIMITS.maxTracks * 16),
});
const assignSchema = z.object({
  roles:z.array(z.enum(["r","l","split","off"])), split:z.int().min(21).max(108),
});
const currentSchema = z.object({
  id:z.string(),assign:assignSchema,guided:z.boolean(),start:z.number().nonnegative(),end:positive,land:z.boolean(),
});
const speedSchema=z.int().min(30).max(100);
const planSchema = z.object({
  at:z.string(),done:z.array(z.string()),speed:speedSchema,paper:z.boolean(),finished:z.boolean(),
  manual:z.object({hand:z.enum(["l","r","b"]),mode:z.enum(["learn","tempo","recall"]),hint:z.int().min(0).max(2),
    goal:speedSchema,back:z.boolean(),repeat:z.boolean()}),
  series:z.int().nonnegative(),best:z.int().nonnegative(),pending:z.string().optional(),
  paperOnly:z.boolean().optional(),delay:z.int().min(-150).max(150).optional(),
  previous:z.array(z.tuple([z.string(),z.enum(["miss","early","late"])])).optional(),
});
export type Source=z.infer<typeof sourceSchema>;
export type Assignment=z.infer<typeof assignSchema>;
export type Current=z.infer<typeof currentSchema>;
export interface Entry { source:Source; current:Current }
const damaged="MIDIが破損しているか、対応していない形式です。別のファイルを選んでください。";

// Check the container as well as the app reader: the SMF library accepts
// truncated chunks and the general reader intentionally ignores some meters.
function verify(bytes: Uint8Array) {
  assertMidiByteLength(bytes.byteLength);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (view.getUint32(0)!==0x4d546864 || view.getUint32(4)!==6) throw new Error(damaged);
  const format=view.getUint16(8), count=view.getUint16(10), division=view.getUint16(12);
  if (format>1 || !division || division>=32768 || (!format && count!==1))
    throw new Error("形式0・1のPPQ MIDIを選んでください。SMPTEには未対応です。");
  if (!count || count>MIDI_INTAKE_LIMITS.maxTracks) throw new Error("トラック数は1〜256です。");
  let pos=14;
  for(let i=0;i<count;i++){
    if(view.getUint32(pos)!==0x4d54726b) throw new Error(damaged);
    pos+=8+view.getUint32(pos+4);
    if(pos>bytes.length) throw new Error(damaged);
  }
  if(pos!==bytes.length) throw new Error(damaged);
  const raw=parseRawSmf(bytes);
  for(const track of parseMidi(bytes).tracks) {
    if(track[track.length-1]?.type!=="endOfTrack") throw new Error(damaged);
    // The general importer repairs unfinished and zero-length notes. Do not
    // silently assign those invented durations to a practice score.
    const held=new Map<number,{starts:number[];first:number}>();
    let tick=0;
    for(const event of track) {
      tick+=event.deltaTime;
      if((event.type==="noteOn" || event.type==="noteOff") && event.channel!==9) {
        const key=event.channel*128+event.noteNumber;
        const queue=held.get(key)??{starts:[],first:0};
        if(event.type==="noteOn" && event.velocity>0) {
          queue.starts.push(tick);
          held.set(key,queue);
        } else if(queue.starts.length) {
          if(queue.starts[queue.first++]>=tick) throw new Error("長さが0の音があります。音の長さを確認してください。");
          if(queue.first===queue.starts.length) held.delete(key);
        }
      }
      if(event.type==="timeSignature" && (event.numerator<1||event.numerator>12||![2,4,8,16].includes(event.denominator)))
        throw new Error("この拍子は表示できません。分子1〜12、分母2・4・8・16の曲を選んでください。");
    }
    if(held.size) throw new Error("離鍵のない音があります。音の終わりを確認してください。");
  }
  return raw;
}
function invalidFile(message:string,cause:unknown){return Object.assign(new Error(message),{cause});}
export function decode(bytes:Uint8Array,title:string,id:string):Source {
  let raw;
  try { raw=verify(bytes); } catch(e) {
    if(e instanceof IntakeBudgetError) throw invalidFile("安全な読込上限を超えています。より短い曲を選んでください。",e);
    if(e instanceof Error && /[ぁ-ん]/u.test(e.message)) throw e;
    throw invalidFile(damaged,e);
  }
  const first=raw.timeSignatureChanges[0];
  const m=first?.tick===0?first.numerator:4, denominator=first?.tick===0?first.denominator:4;
  if(raw.timeSignatureChanges.some(c=>c.numerator!==m || c.denominator!==denominator))
    throw new Error("途中で拍子が変わる曲には未対応です。拍子ごとに分けてください。");
  const beat=(tick:number)=>tick/raw.ticksPerBeat*denominator/4;
  const tempos=[{t:0,bpm:120}];
  for(const x of raw.tempoChanges) {
    if(x.bpm>600 || x.bpm<10) throw new Error("対応テンポは四分音符で10〜600 BPMです。");
    const t=beat(x.tick);
    if(tempos[tempos.length-1].t===t) tempos.pop();
    tempos.push({t,bpm:x.bpm});
  }
  const tracks=new Map<string,Source["tracks"][number]>();
  let bars=0;
  for(const n of raw.notes) {
    if(n.channel===9) continue;
    if(n.pitch<21 || n.pitch>108) throw new Error("88鍵の音域外の音があります。A0〜C8の曲を選んでください。");
    const label="トラック "+(n.trackIndex+1)+" · Ch "+(n.channel+1);
    let track=tracks.get(label);
    if(!track) {track={label,notes:[]}; tracks.set(label, track);}
    const t=beat(n.startTick), d=beat(n.durationTick);
    if(!d || !Number.isFinite(t)) throw new Error(damaged);
    track.notes.push({t,d,k:n.pitch,v:n.velocity});
    bars=Math.max(bars,Math.floor(t/m)+1,Math.ceil((t+d)/m));
  }
  if(!tracks.size) throw new Error("練習できる音がありません。打楽器以外の音がある曲を選んでください。");
  return sourceSchema.parse({title:title.split(/[\\/]/).pop()?.slice(0,120) || "無題",id,m,denominator,bars,tempos,tracks:[...tracks.values()]});
}
// Native drops carry paths, browser drops and the picker carry File objects.
// Retain only the basename and the content hash, never the native path.
export async function loadFiles(files: readonly File[] | readonly string[]) {
  if (!files.length) return;
  if (files.length !== 1) throw new Error("MIDIを1曲だけ選んでください。");
  const file = files[0];
  const sizeError = "空でない16 MB以下のMIDIを選んでください。";
  if (typeof file !== "string" && (file.size < 1 || file.size > MIDI_INTAKE_LIMITS.maxBytesPerFile)) throw new Error(sizeError);
  const name = typeof file === "string" ? file.split(/[\\/]/).pop() ?? "" : file.name;
  if (!/\.midi?$/i.test(name)) throw new Error("MIDIファイル（.mid / .midi）を選んでください。");
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = typeof file === "string" ? (await readBoundedMidiPath(file)).slice() : new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    throw invalidFile(error instanceof IntakeBudgetError ? sizeError : "MIDIを読み込めませんでした。ファイルを確認してください。", error);
  }
  if (!bytes.length || bytes.length > MIDI_INTAKE_LIMITS.maxBytesPerFile) throw new Error(sizeError);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return decode(bytes, name.replace(/\.midi?$/i, ""), Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join(""));
}
export function suggest(source:Source):Assignment {
  const means=source.tracks.map(t=>t.notes.reduce((sum,n)=>sum+n.k,0)/t.notes.length);
  return {split:60,roles:means.map(n=>means.length===1?"split": n >= (Math.min(...means)+Math.max(...means))/2 ? "r":"l")};
}
export function assign(source:Source, assignment:Assignment):Song {
  if(source.tracks.length!==assignment.roles.length) throw new Error("パートの割り当てを確認してください。");
  const {tracks,...metadata}=source;
  const notes: Song["notes"]=[];
  const keys=new Set<string>();
  tracks.forEach((track,i)=>{
    const role=assignment.roles[i];
    if(role==="off") return;
    for(const n of track.notes) {
      const h=role==="split" ? n.k>=assignment.split?"r":"l" : role;
      const key=[h,n.k,n.t].join("/");
      if(!keys.has(key)) notes.push({...n,h});
      keys.add(key);
    }
  });
  if(!notes.length) throw new Error("少なくとも1つのパートを選んでください。");
  return {...metadata, notes:notes.sort((a,b)=>a.t-b.t), assignment:JSON.stringify([assignment.roles,assignment.roles.includes("split")?assignment.split:null])};
}
export function startAt(song:Song):Passage {
  const start=Math.floor(song.notes[0].t/song.m)*song.m;
  return {start,end:Math.min(start+2*song.m,song.bars*song.m),land:true};
}

// Origin-private WebView storage. No paths, device identifiers, raw files,
// demonstration pieces or references to the app's Vault and Dojo stores.
function request<T>(r:IDBRequest<T>): Promise<T> {
  return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);});
}
const libraryName = "harmodeck-song-practice";

// Home needs one label, never the imported MIDI or a new database.
export async function activeSongTitle() {
  if (!globalThis.indexedDB || !(await indexedDB.databases()).some(db => db.name === libraryName)) return;
  const db = await request(indexedDB.open(libraryName));
  try {
    const positions = db.transaction("positions").objectStore("positions");
    const active = await request(positions.get("active"));
    if (typeof active?.id !== "string") return;
    const item = await request(positions.get(active.id));
    if (typeof item?.title === "string") return item.title.slice(0, 120);
  } finally {
    db.close();
  }
}

export async function openLibrary() {
  const dbRequest=indexedDB.open(libraryName,1);
  dbRequest.onupgradeneeded=()=>{
    for(const name of ["sources","positions","plans"]) dbRequest.result.createObjectStore(name);
  };
  const db=await request(dbRequest);
  db.onversionchange=()=>db.close();
  return new SongLibrary(db);
}
export class SongLibrary {
  constructor(private db: IDBDatabase) {}
  close(){this.db.close();}
  async list() {
    const items=await request(this.db.transaction("positions").objectStore("positions").getAll());
    return items.filter(x=>typeof x?.title==="string" && typeof x?.id==="string") as {id:string;title:string}[];
  }
  async read(id?:string):Promise<Entry|undefined> {
    const tx=this.db.transaction(["sources","positions"]);
    const pos=await request(tx.objectStore("positions").get(id ?? "active"));
    if(!pos) return;
    const current=currentSchema.parse(pos);
    const source=sourceSchema.parse(await request(tx.objectStore("sources").get(current.id)));
    return {source,current};
  }
  async resume(song:Song,p:Passage,guided:boolean) {
    if (p.start>=p.end || p.end > song.bars*song.m || !hands(song,p).length) throw new Error("音のある区間を選んでください。");
    const data=await request(this.db.transaction("plans").objectStore("plans").get(recordKey(song,p,guided)));
    return data===undefined ? initialPlan(hands(song,p)[0]) : planSchema.parse(data);
  }
  save(entry:Entry, key:string, plan:Plan, register=false) {
    const {source,current}=entry;
    const tx=this.db.transaction(register?["positions","plans","sources"]:["positions","plans"],"readwrite");
    const result=new Promise<void>((resolve,reject)=>{
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
    if(register) tx.objectStore("sources").put(source,source.id);
    tx.objectStore("positions").put({...current,title:source.title},source.id);
    tx.objectStore("positions").put(current,"active");
    tx.objectStore("plans").put(plan,key);
    return result;
  }
}
