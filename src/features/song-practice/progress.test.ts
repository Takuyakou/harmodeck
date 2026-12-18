import { describe, expect, it } from "vitest";
import { barsIn, dayLabel, nextArt, progressOf, shelfRows, stateOf, unitsOf, type SongMeta } from "./progress";

const meta=(over:Partial<SongMeta>):SongMeta=>({id:"a",title:"曲",m:4,denominator:4,bars:8,assign:"k",progress:{},...over});

describe("song list progress",()=>{
  it("counts every 2-bar unit with a note, past any display cap, and skips silent ones",()=>{
    const notes=[{t:0},{t:3},{t:17},{t:1000}].map(n=>({...n,k:60,d:1,v:1,h:"r" as const}));
    expect(unitsOf({m:4,notes})).toEqual([0,2,125]);
    const many=Array.from({length:300},(_,i)=>({t:i*8,k:60,d:1,v:1,h:"r" as const}));
    expect(unitsOf({m:4,notes:many})).toHaveLength(300);
  });
  it("credits whole bars only: a landing note or a half bar does not clear the next unit",()=>{
    expect(barsIn({start:0,end:16},4)).toEqual([0,1,2,3]);
    expect(barsIn({start:8,end:16},4)).toEqual([2,3]);
    expect(barsIn({start:2,end:10},4)).toEqual([1]);
    expect(barsIn({start:0,end:3},4)).toEqual([]);
  });
  it("bars 1-4 then 3-4 again stay two units; the odd last bar is a unit of its own",()=>{
    const bars=[...new Set([...barsIn({start:0,end:16},4),...barsIn({start:8,end:16},4)])];
    const p=progressOf(meta({bars:5,progress:{k:{units:[0,1,2],bars}}}));
    expect([p.done,p.total,p.mastered]).toEqual([2,3,false]);
    const last=progressOf(meta({bars:5,progress:{k:{units:[0,1,2],bars:[...bars,4]}}}));
    expect(last.done).toBe(3);
  });
  it("keeps each assignment apart: clears made with other parts do not add up",()=>{
    const m=meta({assign:"new",progress:{old:{units:[0],bars:[0,1],mastered:true},new:{units:[0],bars:[]}}});
    expect(progressOf(m)).toMatchObject({done:0,total:1,mastered:false});
    expect(stateOf(m)).toBe("open");
    expect(stateOf({...m,practiced:true})).toBe("active");
    expect(stateOf({...m,assign:"old"})).toBe("mastered");
  });
  it("no target notes is never all clear",()=>{
    expect(stateOf(meta({progress:{k:{units:[],bars:[]}}}))).toBe("open");
  });
  it("counts tabs after the search and favourite filters, and sorts unknown dates last",()=>{
    const rows=[meta({id:"1",title:"Moon",played:5,favorite:true,practiced:true}),meta({id:"2",title:"夜",played:9}),
      meta({id:"3",title:"Moonlit",favorite:true,progress:{k:{units:[0],bars:[0,1],mastered:true}}})];
    const r=shelfRows(rows,{query:"moon",favorite:true,sort:"played"});
    expect(r.counts).toEqual({all:2,active:1,mastered:1,open:0});
    expect(r.sorted.map(x=>x.id)).toEqual(["1","3"]);
    expect(shelfRows(rows,{query:"",favorite:false,sort:"title"}).sorted.map(x=>x.title)).toEqual(["Moon","Moonlit","夜"]);
  });
  it("labels the last practice day without inventing one",()=>{
    const now=new Date(2026,11,18,10).getTime();
    expect(dayLabel(undefined,now)).toBe("—");
    expect(dayLabel(new Date(2026,11,18,1).getTime(),now)).toBe("今日");
    expect(dayLabel(new Date(2026,11,17,23).getTime(),now)).toBe("昨日");
    expect(dayLabel(new Date(2026,11,10).getTime(),now)).toBe("8日前");
  });
  it("gives a new song the jacket picture the fewest songs use, so eight songs never repeat one",()=>{
    const metas:{art?:number}[]=[{}];
    for(let i=0;i<8;i++) metas.push({art:nextArt(metas)});
    expect(metas.slice(1).map(m=>m.art)).toEqual([0,1,2,3,4,5,6,7]);
    expect(nextArt([...metas,{art:0},{art:2}])).toBe(1);
  });
});
