import type { Passage, Song } from "./score";

/** One part assignment's clears. Bars are 0-based; a unit is bars 2u and 2u + 1. */
export interface Progress { units:number[]; bars:number[]; mastered?:boolean }
export interface SongMeta {
  id:string; title:string; m:number; denominator:number; bars:number;
  /** Undefined when the tempo changes inside the song. */
  bpm?:number;
  added?:number; played?:number; practiced?:boolean; favorite?:boolean;
  /** The jacket picture, 0–7. Older rows have none and fall back to the id. */
  art?:number;
  /** The current assignment's key; progress keeps every assignment apart. */
  assign:string;
  progress:Record<string,Progress>;
}
export type SongState="open"|"active"|"mastered";
export type ShelfTab="all"|SongState;
export type ShelfSort="played"|"added"|"title"|"near";

/** The picture the fewest saved songs use (lowest first), so a short list shows no repeats. */
export const nextArt=(metas:readonly {art?:number}[])=>{
  const used=Array<number>(8).fill(0);
  for(const m of metas) if(m.art!==undefined) used[m.art]++;
  return used.indexOf(Math.min(...used));
};
export const assignmentKey=(a:{roles:string[];split:number})=>JSON.stringify([a.roles,a.roles.includes("split")?a.split:null]);

/** The 2-bar units, counted from the first bar, that hold a note to play. No display cap. */
export function unitsOf(song:Pick<Song,"m"|"notes">) {
  return [...new Set(song.notes.map(n=>Math.floor(n.t/(2*song.m))))].sort((a,b)=>a-b);
}
/** The whole bars a passage covers. A landing note past the end is not a bar of its own. */
export function barsIn(p:Pick<Passage,"start"|"end">,m:number) {
  const bars:number[]=[];
  for(let b=Math.ceil(p.start/m);(b+1)*m<=p.end;b++) bars.push(b);
  return bars;
}
export function unitDone(cleared:ReadonlySet<number>,unit:number,totalBars:number) {
  return cleared.has(2*unit) && (2*unit+1>=totalBars || cleared.has(2*unit+1));
}
export function progressOf(meta:Pick<SongMeta,"bars"|"assign"|"progress">) {
  const p=meta.progress[meta.assign];
  if(!p) return {done:0,total:0,mastered:false,doneUnits:new Set<number>()};
  const cleared=new Set(p.bars);
  const doneUnits=new Set(p.units.filter(u=>unitDone(cleared,u,meta.bars)));
  return {done:doneUnits.size,total:p.units.length,mastered:Boolean(p.mastered),doneUnits};
}
export function stateOf(meta:SongMeta):SongState {
  const p=progressOf(meta);
  if(p.mastered) return "mastered";
  return meta.practiced||p.done ? "active" : "open";
}

export function shelfRows(rows:readonly SongMeta[],{query,favorite,sort}:{query:string;favorite:boolean;sort:ShelfSort}) {
  const q=query.trim().toLocaleLowerCase("ja");
  const found=rows.filter(r=>(!favorite||r.favorite)&&(!q||r.title.toLocaleLowerCase("ja").includes(q)));
  const counts={all:found.length,active:0,mastered:0,open:0};
  for(const r of found) counts[stateOf(r)]++;
  const near=(r:SongMeta)=>{const p=progressOf(r);return p.mastered?-1:p.total?p.done/p.total:0;};
  const title=(a:SongMeta,b:SongMeta)=>a.title.localeCompare(b.title,"ja");
  // Unknown dates (songs saved before the list existed) sort last rather than being given a date.
  const by:Record<ShelfSort,(a:SongMeta,b:SongMeta)=>number>={
    played:(a,b)=>(b.played??-1)-(a.played??-1)||title(a,b),
    added:(a,b)=>(b.added??-1)-(a.added??-1)||title(a,b),
    title,
    near:(a,b)=>near(b)-near(a)||title(a,b),
  };
  return {counts,sorted:found.sort(by[sort])};
}

export function dayLabel(time:number|undefined,now:number) {
  if(time===undefined) return "—";
  const day=(t:number)=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5;};
  const n=day(now)-day(time);
  if(n<=0) return "今日";
  if(n===1) return "昨日";
  if(n<30) return n+"日前";
  const d=new Date(time);
  return d.getFullYear()===new Date(now).getFullYear()?`${d.getMonth()+1}/${d.getDate()}`:`${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`;
}
