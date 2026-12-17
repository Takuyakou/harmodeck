import {
  Judge, clamp, countStart, excerpt, hands, mod, modeName, noteId, repeated, route, section, timeline, wants,
  type Grade, type Hand, type Issue, type Passage, type PracticeMode, type Section, type Song, type Step,
} from "./score";

export type Run = "idle" | "preparing" | "intro" | "listen" | "sample" | "practice" | "paused" | "result";
export interface Manual {
  hand: Hand; mode: PracticeMode; hint: number; goal: number; back: boolean; repeat: boolean;
}
export interface Plan {
  at: string; done: string[]; speed: number; paper: boolean; finished: boolean;
  manual: Manual; series: number; best: number; pending?: string;
  // Prior valid lap only. Event identity includes original position, pitch and part.
  paperOnly?:boolean; delay?:number;
  previous?: Array<[string,Issue["type"]]>;
}
export interface Drill extends Section { issue: Issue; attempt: number }
type Results = ReturnType<Judge["result"]> & {
  paper:boolean; hand:Hand; mode:PracticeMode; speed:number; back:boolean; hint:number;
};
export interface Output {
  /** Undefined on the synchronous warm path. Pending starts are cancellable. */
  ready?(): Promise<boolean> | undefined;
  note(k:number, seconds:number, volume:number, delaySeconds:number): void;
  click(accent:boolean, delaySeconds:number): void;
  stop(): void;
}
export function initialPlan(hand: Hand): Plan {
  return {at:"listen", done:[], speed:60, paper:false, finished:false, series:0, best:0,
    manual:{hand, mode:"learn", hint:0, goal:70, back:true, repeat:false}};
}
export const recordKey = (s: Song, p: Passage, guided: boolean) =>
  JSON.stringify([s.id, s.assignment, p.start, p.end, p.land, guided ? "auto" : "manual"]);
export function adjacent(song: Song, p: Passage, next=true, join=false): Passage | undefined {
  const start = next ? p.end : Math.max(0,p.start-2*song.m);
  const end = next ? Math.min(song.m*song.bars,p.end+2*song.m) : p.start;
  if (!hands(song,{start,end,land:p.land}).length) return;
  return {start:join ? Math.min(p.start,start) : start,end:join ? Math.max(p.end,end) : end, land:p.land};
}

/** Owns exactly one passage + hand assignment + mode. No timer, audio or storage
 * singletons. Input and transport calls take dates on the same monotonic clock. */
export class Session {
  readonly parts;
  readonly steps;
  readonly plan;
  index = 0;
  run: Run = "idle";
  private suspended: Run = "idle";
  private epoch = 0;
  private intent = 0;
  private resumedAt = 0;
  private nextAudio = 0;
  private nextClick = 0;
  private previous: Issue[] = [];
  private weak = 0;
  private aidChanged = false;
  private collected = new Set<number>();
  private flashSeq = 0;
  readonly held = new Set<number>();
  readonly pcKeys = new Set<number>();
  readonly flash = new Map<number, {mark: Grade | "r" | "l"; expiry:number; seq:number}>();
  time!: ReturnType<typeof timeline>;
  slice!: ReturnType<typeof section>;
  judge!: Judge;
  drill?: Drill;
  last?: Results;
  gate = 0;
  beat = 0;
  waiting = false;
  round = 1;
  peek?: number;
  report = "";
  metro = false;
  delay = 0;
  exampleDone = false;
  revision = 0;

  constructor(
    readonly song: Song, readonly p: Passage, readonly guided: boolean,
    saved: Plan | undefined, public output: Output, readonly persist: (plan: Plan) => void,
  ) {
    this.parts = hands(song, p);
    if (!this.parts.length) throw new Error("この区間に音がありません。");
    this.steps = route(this.parts);
    this.plan = saved ? structuredClone(saved) : initialPlan(this.parts[0]);
    this.delay = this.plan.delay??0;
    this.index = Math.max(0,this.steps.findIndex(x => x.id === this.plan.at));
    if (this.parts.length === 1) this.plan.manual.hand = this.parts[0];
    this.prepare();
    if (!this.plan.previous) this.plan.series = 0; // pre-history plans cannot prove a pair
    else {
      const byId = new Map(this.slice.targets.map(n => [noteId(n),n]));
      for (const [id,type] of this.plan.previous) {
        const n = byId.get(id);
        if (n) this.previous.push({n,type});
        else this.plan.series = 0;
      }
    }
  }
  completed(step:Step) {
    return this.plan.done.includes(step.id) || (step.id==="less" && !!this.plan.paperOnly);
  }
  get step(): Step {
    if (this.guided) return this.steps[this.index];
    const m = this.plan.manual;
    return {...m, id:"manual", part:m.hand, text:modeName[m.mode]};
  }
  get hand() { return this.demo ? this.steps[0].hand : this.step.hand; }
  get speed() {
    const d = this.drill;
    return d?.attempt === 3 && d.issue.type !== "miss" ? Math.max(30,this.plan.speed-10) : this.plan.speed;
  }
  get start() { return this.drill?.a ?? this.p.start; }
  get live() { return this.run !== "idle" && this.run !== "paused" && this.run !== "result"; }
  get busy() { return this.live || this.run === "paused"; }
  get active() { return this.run === "paused" ? this.suspended : this.run; }
  get demo() { return this.active === "listen" || this.active === "intro"; }
  get waitingMode() {
    return this.active === "practice" && (this.step.mode === "learn" ||
      (this.drill?.attempt === 3 && this.drill.issue.type === "miss"));
  }
  get back() { return this.parts.length === 2 && this.hand !== "b" && (this.guided || this.plan.manual.back); }
  get cursor() { return this.peek ?? this.beat; }
  get noCursor() {
    return this.plan.paper && this.step.mode === "recall" && this.active === "practice"
      && this.beat >= this.start && !this.drill && this.peek === undefined;
  }
  get endMs() {
    const last = this.slice.targets[this.slice.targets.length - 1];
    const end = this.drill ? this.drill.b + .72 : this.slice.landing === undefined ? this.p.end : this.slice.landing + .72;
    return Math.max(this.time.ms(end), this.time.ms(last.t)+225+Math.max(0,this.delay));
  }
  private prepare() {
    this.time = timeline(this.song, this.speed);
    this.slice = section(this.song,this.p,this.hand,this.drill);
    this.judge = new Judge(this.slice.targets, this.time, {...this.p,start:this.start});
    this.gate = this.nextAudio = 0;
    this.waiting = this.exampleDone = false;
    this.peek = undefined;
    this.collected.clear();
    this.flash.clear();
    this.beat = this.start;
    this.aidChanged = false;
    this.revision++;
  }
  private save() {
    this.plan.delay = this.delay;
    this.plan.previous = this.previous.map(i=>[noteId(i.n),i.type]);
    this.persist(structuredClone(this.plan));
  }
  private silence() {
    this.intent++;
    this.output.stop();
    this.held.clear();
    this.pcKeys.clear();
    this.flash.clear();
  }
  stop(message="") {
    this.silence();
    this.run = "idle";
    this.drill = undefined;
    this.last = undefined;
    this.report = message;
    this.prepare();
  }
  dispose() { this.silence(); this.run = "idle"; }
  pause(now:number) {
    if (!this.live) return;
    if (this.run==="preparing") return this.stop("開始を取り消しました");
    this.suspended = this.run;
    if (!this.waiting) this.beat = this.position(now);
    this.silence();
    this.run = "paused";
    this.peek = undefined;
    // Cancel lookahead and rebook only notes strictly beyond the frozen position.
    this.nextAudio = this.slice.part.findIndex(n => n.t > this.beat || (this.waiting && n.t === this.beat));
    if (this.nextAudio < 0) this.nextAudio = this.slice.part.length;
    this.nextClick = Math.floor(this.beat)+1;
  }
  toggle(now:number) {
    if (this.live) return this.pause(now);
    if (this.run === "paused") {
      this.peek = undefined;
      this.run = this.suspended;
      this.resumedAt = now;
      this.epoch = now - this.time.ms(this.beat);
      return;
    }
    this.begin(now);
  }
  begin(now:number, kind: Run = this.step.id === "listen" ? "intro" : "practice", report="") {
    this.silence();
    if (kind === "listen" || kind === "sample") this.drill = undefined;
    const ready=this.output.ready?.();
    if(!ready) return this.play(now,kind,report);
    this.run="preparing";
    this.report="音源を準備しています";
    const id=this.intent, requested=performance.now();
    // Preserve the caller's monotonic timebase. No score time, judgment or
    // audio reservations exist before both samples and the context are ready.
    void ready.then(ok=>{
      if(id!==this.intent || this.run!=="preparing")return;
      if(!ok)return this.stop("音源を開けませんでした。もう一度開始してください");
      this.play(now+(performance.now()-requested),kind,report);
    },()=>{
      if(id===this.intent)this.stop("音源を開けませんでした。もう一度開始してください");
    });
  }
  private play(now:number,kind:Run,report:string) {
    this.report = report;
    this.run = kind;
    this.last = undefined;
    this.prepare();
    if (kind === "practice" && !this.waitingMode) this.beat = countStart(this.start, this.song.m);
    this.nextClick = Math.ceil(this.beat);
    this.resumedAt = now;
    this.epoch = now - this.time.ms(this.beat);
    this.tick(now);
  }
  change(settings: Partial<Manual>, speed = this.plan.speed) {
    this.stop();
    if (settings.hand && settings.hand !== this.plan.manual.hand) this.plan.pending = undefined;
    if (speed !== this.plan.speed) {
      this.plan.done = [];
      this.plan.paperOnly = false;
      this.plan.finished = false;
    }
    Object.assign(this.plan.manual,settings);
    this.plan.speed = speed;
    this.clearSeries();
    this.prepare();
    this.save();
  }
  paper() {
    this.plan.paper = !this.plan.paper;
    if (this.step.mode !== "learn" && !this.drill) {
      this.clearSeries();
      if (this.busy && this.beat >= this.start) this.aidChanged = true;
    }
    if (!this.plan.paper && this.exampleDone) this.stop();
    this.save();
  }
  private clearSeries() {
    this.previous = [];
    this.plan.series = this.weak = 0;
  }
  select(i:number, now:number, play=this.live) {
    if (i < 0 || i >= this.steps.length || !this.guided) return;
    this.stop();
    this.clearSeries();
    this.round = 1;
    this.index = i;
    this.plan.at = this.step.id;
    if (this.step.id==="less") this.plan.paperOnly=false;
    this.plan.finished = false;
    this.plan.pending = undefined;
    this.plan.paper = this.step.id === "score";
    this.prepare();
    this.save();
    if (play) this.begin(now);
  }
  skip(now:number) {
    if (this.drill) return this.restore(now);
    this.select(this.index+1, now);
  }
  private advance(now:number) {
    if (!this.plan.done.includes(this.step.id)) this.plan.done.push(this.step.id);
    if (this.index+1 === this.steps.length) {
      this.plan.finished = this.steps.every(x=>this.completed(x));
      this.save();
      this.run = "result";
      this.silence();
      return;
    }
    const wasPaper = this.plan.paper;
    let i = this.index+1;
    if (wasPaper && this.steps[i].id === "less") { this.plan.paperOnly=true; i++; }
    this.select(i, now, false);
    if (wasPaper) { this.plan.paper = true; this.save(); }
    this.begin(now);
  }
  private light(k:number, mark:Grade|"r"|"l", now:number) {
    this.flash.set(k,{mark,expiry:now+325,seq:++this.flashSeq});
    this.revision++;
  }
  private position(now:number) {
    const t = this.time.beat(now - this.epoch);
    const waitAt = this.waitingMode ? this.slice.groups[this.gate]?.t : undefined;
    return waitAt === undefined ? t : Math.min(t,waitAt);
  }
  down(k:number, received:number, pc=false) {
    if (k < 21 || k > 108 || (this.live && received < this.resumedAt)) return;
    (pc?this.pcKeys:this.held).add(k);
    if (this.run !== "practice") return;
    if (this.waitingMode) {
      const g = this.slice.groups[this.gate];
      if (!g || (!this.waiting && this.position(received)+1e-7 < g.t)) return;
      this.beat = g.t;
      this.waiting = true;
      const note = g.notes.find(n => n.k === k);
      if (!note) {
        const first = g.notes.find(n => !this.collected.has(n.k));
        if (first) this.judge.marks.set(first,"bad");
        this.light(k,"bad",received);
        return;
      }
      this.judge.inputs++;
      this.collected.add(k);
      this.judge.accept(note,"ok");
      this.light(k,"ok",received);
      if (this.collected.size === g.notes.length) {
        this.gate++;
        this.collected.clear();
        this.waiting = false;
        this.epoch = received - this.time.ms(this.beat);
        this.schedule(received);
      }
    } else {
      const grade = this.judge.strike(k, received - this.epoch - this.delay);
      if (grade) this.light(k,grade,received);
    }
  }
  inspect(t:number) {
    if (this.live || this.run === "result") return;
    this.peek = clamp(t,this.p.start,this.slice.landing ?? this.p.end-.001);
    this.output.stop();
    const g = this.slice.printed.reduce((a,b) => Math.abs(b.t-this.cursor)<Math.abs(a.t-this.cursor)?b:a);
    if (Math.abs(g.t-this.cursor) <= .5) for (const n of g.notes) this.output.note(n.k,.4,n.v,0);
  }
  private schedule(now:number) {
    const bound = this.waitingMode ? this.slice.groups[this.gate]?.t ?? Infinity : Infinity;
    const horizon = Math.min(this.time.beat(now + 55 - this.epoch), this.time.beat(this.endMs));
    while (this.nextClick <= horizon && this.nextClick < bound) {
      const t = this.nextClick++;
      const delay = this.epoch+this.time.ms(t)-now;
      if (delay >= -50 && (this.metro || t < this.start)) this.output.click(mod(t,this.song.m) === 0, Math.max(0,delay)/1000);
    }
    const {part} = this.slice;
    while (this.nextAudio < part.length) {
      const n = part[this.nextAudio];
      if (n.t > horizon || n.t >= bound) break;
      this.nextAudio++;
      const own = wants(this.hand,n);
      if (this.active === "sample") {
        if (!own) continue;
        const mark = (["ok","bad","early","late","miss"] as const)[(this.nextAudio-1)%5];
        this.judge.marks.set(n,mark);
        if (mark === "miss") continue;
      } else if (!this.demo && (own || !this.back)) continue;
      const start = this.time.ms(n.t);
      const delay = Math.max(0,this.epoch+start-now);
      this.output.note(n.k, (this.time.ms(n.t+n.d)-start)/1000,n.v*(own ? 1 : .68),delay/1000);
      if (this.demo || this.step.hint < 2) this.light(n.k,n.h,now+delay);
    }
  }
  tick(now:number) {
    for (const [k,f] of this.flash) if (f.expiry <= now) { this.flash.delete(k); this.revision++; }
    if (!this.live || this.waiting || this.run==="preparing") return;
    this.beat = this.position(now);
    const gate = this.slice.groups[this.gate];
    if (this.waitingMode && gate && this.beat >= gate.t-1e-8) {
      this.waiting = true;
      this.beat = gate.t;
    }
    this.schedule(now);
    if (this.run === "practice" && !this.waitingMode)
      this.judge.expire(now-this.epoch-this.delay,n => this.light(n.k,"miss",now));
    if (!this.waiting && now-this.epoch >= this.endMs) this.finish(now);
  }
  private finish(now:number) {
    if (this.run === "intro") return this.advance(now);
    if (this.run === "listen") return this.stop("お手本が終わりました");
    if (this.run === "sample") {
      this.silence(); this.run = "idle"; this.exampleDone = true; this.report = "判定デモ終了"; return;
    }
    if (!this.judge.inputs) return this.stop("入力がありません。準備ができたら再開できます");
    const r = this.judge.result();
    if (this.drill) {
      if (!r.problems.length && !r.extra || this.drill.attempt >= 3) return this.restore(now);
      this.drill.attempt++;
      return this.begin(now);
    }
    const waiting = this.waitingMode;
    if (this.aidChanged && this.step.id!=="score" && !waiting) {
      this.clearSeries();
      this.save();
      return this.begin(now,"practice","新しい表示でもう一度");
    }
    if (this.plan.pending && !r.problems.some(i => noteId(i.n) === this.plan.pending)) this.plan.pending = undefined;
    const recurring = !waiting && repeated(r.problems, this.previous);
    this.previous = r.problems;
    if (recurring && !this.plan.pending) {
      this.plan.pending = noteId(recurring.n);
      this.clearSeries();
      this.save();
      this.drill = {...excerpt(recurring,this.slice.printed,this.p.start), issue:recurring, attempt:1};
      return this.begin(now);
    }
    const needPaper = this.step.id === "score" && (!this.plan.paper || this.aidChanged);
    const stable = !waiting && r.stable && !this.plan.pending && !needPaper;
    this.plan.series = stable ? this.plan.series+1 : 0;
    if (stable) this.plan.best = Math.max(this.plan.best,this.speed);
    this.weak = stable ? 0 : this.weak+1;
    this.last = {...r, hand:this.hand, mode:this.step.mode, paper:this.plan.paper,
      speed:this.speed, back:this.back, hint:this.step.hint};
    this.save();
    if (this.guided && (waiting || (stable && this.plan.series >= (this.step.mode === "tempo" ? 2 : 1)))) {
      return this.advance(now);
    }
    if (!this.guided && (!this.plan.manual.repeat || this.weak >= 2 || waiting)) {
      this.silence(); this.run = "result"; return;
    }
    if (needPaper) {
      this.plan.paper = true; this.save(); return this.stop("楽譜で仕上げをもう一度");
    }
    if (this.weak >= 2 || this.plan.pending) {
      this.weak = 0; return this.stop("今の段階から再開できます");
    }
    this.round++;
    this.begin(now,"practice",stable?"もう一度、同じ速さで":"同じところをもう一度");
  }
  private restore(now:number) {
    this.drill = undefined;
    this.clearSeries();
    this.begin(now,"practice","元の区間で確認しましょう");
  }
}
