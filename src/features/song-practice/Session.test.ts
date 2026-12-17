import {describe,expect,it} from "vitest";
import {Session, adjacent, initialPlan, recordKey, type Output} from "./Session";
import {countStart, Judge, repeated, section, timeline, type Note, type Song, type Hand} from "./score";

const part = {start:32,end:40,land:true};
function phrase() {
  const notes: Note[] = [];
  const line = (h:"l"|"r", times:number[],pitches:number[]) => times.forEach((t,i) =>
    notes.push({h,t:t+32,k:pitches[i],v:.7,d:.44}));
  line("r",[0,.5,1,2,2.5,3,4,4.5,5,6,6.5,7,8],[64,67,72,74,76,74,72,71,69,64,67,69,65]);
  line("l",[0,1,1.5,2,3,3.5,4,5,5.5,6,7,7.5,8],[48,55,60,55,60,55,45,52,57,52,57,52,53]);
  return {id:"test",title:"夜の小径",m:4,denominator:4,bars:12,tempos:[{t:0,bpm:120}],
    notes:notes.sort((a,b) => a.t-b.t),assignment:"lr"};
}
const quiet:Output = {stop(){},note(){},click(){}};
function player(song: Song = phrase(), guided=true, saved?:ReturnType<typeof initialPlan>) {
  const session = new Session(song,part,guided,saved,quiet,()=>{});
  let now = 0;
  const end = () => {
    now += session.endMs-session.time.ms(session.beat)+1;
    session.tick(now);
  };
  const play = (omit = -1, offset = 0) => {
    const groups = session.slice.groups;
    for (const g of groups) {
      if (g.t === omit) continue;
      now += session.time.ms(g.t)-session.time.ms(session.beat);
      session.tick(now);
      for (const n of g.notes) session.down(n.k,now+(n.t===36 ? offset : 0));
    }
    end();
  };
  return {session,play,end,now:()=>now};
}
describe("Gate 1 passage",()=>{
  it("one start, untimed note finding, single-hand accompaniment, two+two+two laps, remove hints, finish",()=>{
    const {session:s,play,end} = player();
    const booked:number[]=[];
    s.output = {...quiet,note:k=>booked.push(k)};
    s.begin(0); end();
    expect([s.hand,s.waiting,s.beat]).toEqual(["r",true,32]);
    s.tick(8800); s.down(63,8801);
    expect(s.gate).toBe(0);
    booked.length=0;
    for (const h of ["r","l"]) {
      expect(s.hand).toBe(h); expect(s.back).toBe(true);
      play(); expect(s.step.mode).toBe("tempo");
      expect(s.beat).toBe(28);
      play(); expect(s.plan.series).toBe(1);
      play();
    }
    expect(booked).toContain(48);
    booked.length=0;
    expect(s.back).toBe(false);
    play(); play();
    expect(s.step.id).toBe("less"); expect(s.step.hint).toBe(1);
    play();
    expect(s.plan.paper).toBe(true); expect(s.noCursor).toBe(false);
    play();
    expect(booked).toHaveLength(0);
    expect(s.last).toMatchObject({count:24,pitch:24,beat:24,hand:"b",back:false,paper:true});
    expect(s.run).toBe("result"); expect(s.plan.done.length).toBe(8);
    expect(adjacent(s.song,part)).toMatchObject({start:40,end:48});
    expect(adjacent(s.song,part,true,true)).toMatchObject({start:32,end:48});
    expect(adjacent(s.song,{...part,end:48})).toBeUndefined();
  });
  it("a repeated omission wins over 11/12; reconnect D-C-B then verify in the original run",()=>{
    const {session:s,play}=player();
    s.select(2,0,true); play(36); play(36);
    expect(s.drill).toMatchObject({a:35,b:36.5,attempt:1});
    expect(s.beat).toBe(32);
    expect(s.slice.targets.map(n=>n.k)).toEqual([74,72,71]);
    play(); expect(s.drill).toBeUndefined();
    expect(s.plan.pending).toBeDefined(); expect(s.plan.series).toBe(0);
    play(); expect(s.plan.pending).toBeUndefined(); expect(s.plan.series).toBe(1);
    play(); expect(s.hand).toBe("l");
  });
  it("three local attempts maximum, third uses wait mode for pitch",()=>{
    const {session:s,play}=player();
    s.select(2,0,true); for(let i=0;i<4;i++) play(36);
    expect(s.waitingMode).toBe(true);
    play(); expect(s.drill).toBeUndefined(); expect(s.speed).toBe(60);
    play(36); expect(s.run).toBe("idle"); expect(s.plan.pending).toBeTruthy();
  });
  it("consistent late hits trigger a slower repair; restores speed",()=>{
    const {session:s,play}=player();
    s.select(2,0,true);
    for(let i=0;i<4;i++) play(-1,125);
    expect(s.speed).toBe(50); play(-1,125); expect(s.speed).toBe(60);
    expect(s.drill).toBeUndefined();
  });
  it("skips, listens, demos and no-input laps do not earn achievements",()=>{
    const {session:s,end,now}=player();
    s.begin(0,"listen");end();s.begin(now(),"sample");end();
    expect(s.plan.at).toBe("listen");
    s.begin(now());s.skip(now());s.skip(now());end();
    expect(s.run).toBe("idle");expect(s.plan.at).toBe("r-beat");expect(s.plan.done).toEqual([]);
  });
  it("retains the same clock, note and grade when switching views; pause freezes the cursor",()=>{
    const {session:s}=player();
    s.select(1,0,true);s.down(64,10);s.tick(100);
    const t = s.beat;
    s.paper(); expect(s.beat).toBe(t);
    s.pause(100);s.tick(9999); expect(s.beat).toBe(t);
    s.toggle(10000);s.tick(10400);expect(s.waiting).toBe(true);
    expect(s.judge.hits.size).toBe(1);expect(s.beat).toBe(32.5);
  });
  it("one hand only, simultaneous key shared, chord tones collected sequentially",()=>{
    const song=phrase();
    const n=song.notes.find(n=>n.h==="r")!;
    song.notes=[n,{...n,k:72},{...n,k:83}];
    const {session:s}=player(song);
    expect(s.steps.map(x=>x.id)).toEqual(["listen","r-learn","r-beat","less","score"]);
    expect(s.slice.landing).toBeUndefined();
    s.select(1,0,true);
    for(const k of [72,83,64]) { s.down(k,100);s.held.clear(); }
    expect(s.gate).toBe(1);
    song.notes.push({...n,h:"l"});
    expect(section(song,part,"b").targets.length).toBe(3);
  });
  it("segregates record keys, avoids empty next intervals",()=>{
    const song=phrase();
    const key = recordKey(song,part,true);
    for(const different of [
      recordKey(song,part,false),recordKey({...song,id:"X"},part,true),recordKey({...song,assignment:"rl"},part,true),
      recordKey(song,{...part,start:33},true),recordKey(song,{...part,land:false},true),
    ]) expect(different).not.toBe(key);
    expect(adjacent({...song,notes:song.notes.filter(n=>n.t<40)},part)).toBeUndefined();
    expect(initialPlan("l").manual.hand).toBe("l");
  });
});
describe("arrival, thresholds and score identity",()=>{
  const song=phrase();
  const time=timeline(song,60);
  const judge=(h:Hand="r")=>new Judge(section(song,part,h).targets,time,part);
  it.each([-201,-200,-199,-101,-100,-99,0,99,100,101,199,200,201])("first note at %i ms",delta=>{
    const j=judge();
    const mark = j.strike(64,time.ms(part.start)+delta);
    expect(j.hits.size).toBe(Math.abs(delta)<=200 ? 1 : 0);
    if (j.hits.size) expect(mark).toBe(Math.abs(delta)<=100 ? "ok" : delta<0?"early":"late");
  });
  it("a consumed nearest note never shadows another unconsumed note",()=>{
    const j=judge(), n=j.targets[0];
    const close = new Judge([n,{...n,t:n.t+.216}],time,part);
    for (const offset of [0,80,90]) close.strike(n.k,time.ms(n.t)+offset);
    expect(close.result()).toMatchObject({pitch:2,beat:2,extra:1,stable:false});
  });
  it("landing is mandatory, never in either fraction; extra note affects pitch only",()=>{
    const j=judge();
    for (const n of j.targets) if(n.t<40) j.strike(n.k,time.ms(n.t));
    j.strike(88,time.ms(33));
    expect(j.result()).toMatchObject({pitch:12,count:12,beat:12,extra:1,stable:false});
    j.strike(65,time.ms(40)+199);
    expect(j.result()).toMatchObject({pitch:12,count:12,beat:12,extra:1,stable:true});
  });
  it("does not truncate the last late hit at the barline",()=>{
    const n={...song.notes[0],t:39.99,h:"r" as const};
    const {session:s}=player({...song,notes:[n]});
    s.select(2,0,true);
    const ms=s.time.ms(n.t)-s.time.ms(s.beat);
    s.tick(ms+120); s.down(n.k,ms+150); expect(s.judge.hits.size).toBe(1);
  });
  it("same pitch at a different place or early then late is not recurring",()=>{
    const n=judge().targets[0];
    const issue = {n,type:"early" as const};
    expect(repeated([issue],[{...issue,n:{...n,t:33}}])).toBeUndefined();
    expect(repeated([issue],[{n,type:"late"}])).toBeUndefined();
  });
  it("keeps pickup accents and inverts tempo maps including count-in",()=>{
    expect(countStart(35,4)).toBe(32);expect(countStart(33.5,4)).toBe(28);
    const t=timeline({...song,denominator:8,tempos:[...song.tempos,{t:2,bpm:60}]},100);
    expect(t.ms(3)).toBe(1000);
    for(const at of [-4,0,1.25,2,3,99.1]) expect(t.beat(t.ms(at))).toBeCloseTo(at,9);
  });
});
it("resume compares the same note and direction, then forgets a repaired pair",()=>{
  const first=player();
  first.session.select(2,0,true); first.play(36);
  const saved=first.session.plan;
  const next=player(phrase(),true,saved);
  next.session.begin(0); next.play(36);
  expect(next.session.drill?.a).toBe(35);
  next.play(); next.play(); next.play();
  expect(next.session.step.id).toBe("l-learn");
  expect(next.session.plan.pending).toBeUndefined();
  expect(next.session.plan.previous).toEqual([]);
  const other=player(phrase(),true,saved);
  other.session.begin(0); other.play(33);
  expect(other.session.step.id).toBe("l-learn");
  const old=player(phrase(),true,{...saved,previous:undefined});
  old.session.begin(0); old.play(36);
  expect(old.session.step.id).toBe("r-beat");
  expect(old.session.plan.series).toBe(1);
});

it.each(["r","l"] as const)("reports no accompaniment for a %s-only passage",hand=>{
  for(const guided of [true,false]){
    const song=phrase();
    song.notes=song.notes.filter(n=>n.h===hand);
    const {session:s,play}=player(song,guided);
    if(guided) s.select(s.steps.length-1,0);
    s.begin(0);
    play();
    expect(s.last).toMatchObject({hand,back:false});
  }
});

it("defers the entire intro clock until audio is ready, and invalidates stopped or unmounted starts",async()=>{
  for(const action of ["start","stop","dispose","retry","failure"]){
    const {session:s}=player();
    const requests:number[]=[];
    const waiting:Array<(ok:boolean)=>void>=[];
    s.output={...quiet,ready:()=>new Promise(resolve=>waiting.push(resolve)),note:k=>requests.push(k)};
    s.begin(0);
    s.tick(680);
    expect(s.run).toBe("preparing");
    expect(s.beat).toBe(32);
    expect(requests).toEqual([]);
    if(action==="stop")s.stop();
    if(action==="dispose")s.dispose();
    if(action==="retry")s.begin(680);
    for(const ready of waiting)ready(action!=="failure");
    await Promise.resolve();
    expect(requests).toEqual(action==="start"||action==="retry"?[64,48]:[]);
    if(action==="start"){
      for(let ms=10;ms<7250;ms+=10)s.tick(ms);
      expect(requests).toHaveLength(26);
    }
    if(action==="failure"){
      expect(s.run).toBe("idle");
      expect(s.plan.done).toEqual([]);
    }
  }
});
it("can omit the roll after a paper lap but cannot mark a manually skipped stage done",()=>{
  const allowed=player();
  allowed.session.select(5,0,true);
  allowed.session.paper();
  allowed.play();allowed.play();
  expect(allowed.session.step.id).toBe("score");
  allowed.play();
  expect(allowed.session.completed(allowed.session.steps[6])).toBe(true);
  const skipped=player();
  skipped.session.select(6,0,true);
  skipped.session.skip(0);
  skipped.play();
  expect(skipped.session.completed(skipped.session.steps[6])).toBe(false);
  expect(skipped.session.plan.finished).toBe(false);
});
