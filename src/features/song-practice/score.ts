/** Positions are in notated beats (one eighth in 6/8). A performance date is
 * always expressed in milliseconds, never a frame number or a rounded BPM. */
export type Part = "r" | "l";
export type Hand = Part | "b";
export interface Note { t: number; k: number; d: number; v: number; h: Part }
export interface Tempo { t: number; bpm: number }
export interface Song {
  id: string; title: string; m: number; denominator: number; bars: number;
  assignment: string; notes: Note[]; tempos: Tempo[];
}
export interface Passage { start: number; end: number; land: boolean }
export interface Group { t: number; notes: Note[] }
export interface Section { a: number; b: number }
export const wants = (h: Hand, n: { h: Part }) => h === "b" || h === n.h;
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const mod = (n: number, d: number) => (n % d + d) % d;
export const handName = { r: "右手", l: "左手", b: "両手" };
export const modeName = { learn: "つかむ", tempo: "合わせる", recall: "思い出す" };
export const labels = { listen: "お手本", ...handName, finish: "仕上げ" };
export type PracticeMode = keyof typeof modeName;
export interface Step {
  id: string; part: keyof typeof labels; hand: Hand; mode: PracticeMode; hint: number; text: string;
}

export function lastIndex<T>(values: T[], fits: (item: T) => boolean): number {
  let lo = 0, hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (fits(values[mid])) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function timeline(song: Pick<Song,"denominator"|"tempos">, speed: number) {
  const spans: { t:number; ms:number; beatMs:number; bpm:number }[] = [];
  for (const {t, bpm} of song.tempos) {
    const last = spans[spans.length - 1];
    const ms = last ? last.ms + (t - last.t) * last.beatMs : 0;
    spans.push({t, ms, bpm, beatMs: 60000 / bpm * 100 / speed * 4 / song.denominator});
  }
  const at = (t: number) => spans[Math.max(0, lastIndex(spans, s => s.t <= t))];
  return {
    at,
    ms(t: number) { const s = at(t); return s.ms + (t - s.t) * s.beatMs; },
    beat(ms: number) {
      const s = spans[Math.max(0, lastIndex(spans, x => x.ms <= ms))];
      return s.t + (ms - s.ms) / s.beatMs;
    },
  };
}

export function countStart(start: number, meter: number) {
  const lead = mod(start, meter);
  return start - lead - (lead < 2 ? meter : 0);
}

export function hands({notes}: Song, p: Passage) {
  return (["r", "l"] as const).filter(h => notes.some(n => n.h === h && n.t >= p.start && n.t < p.end));
}

export function route(parts: Part[]): Step[] {
  const hand = parts.length === 2 ? "b" : parts[0];
  const steps: Step[] = [{id:"listen", part:"listen", mode:"learn", hand, text:"お手本", hint:0}];
  for (const h of parts) {
    steps.push({id:h+"-learn", part:h, mode:"learn", hand:h, text:handName[h]+"で音取り", hint:0},
      {id:h+"-beat", part:h, mode:"tempo", hand:h, text:handName[h]+"で拍に合わせる", hint:0});
  }
  if (hand === "b") steps.push({id:"b-beat", part:"b", mode:"tempo", hand, text:"両手で合わせる", hint:0});
  steps.push({id:"less", part:"finish", mode:"recall", hand, text:"鍵盤の予告なし", hint:1},
    {id:"score", part:"finish", mode:"recall", hand, text:"楽譜で仕上げ", hint:2});
  return steps;
}

export function groupByTime(notes: Note[]): Group[] {
  const groups: Group[] = [];
  for (const n of notes) {
    const prior = groups[groups.length-1];
    if (prior?.t === n.t) prior.notes.push(n);
    else groups.push({t:n.t, notes:[n]});
  }
  return groups;
}

export function section(song: Song, p: Passage, hand: Hand, drill?: Section) {
  const landing = p.land ? song.notes.find(n => n.t >= p.end && n.t < p.end + song.m && wants(hand,n))?.t : undefined;
  const part = song.notes.filter(n => n.t >= p.start && (n.t < p.end || n.t === landing));
  const printed = part.filter(n => wants(hand, n));
  const unique = new Set<string>();
  const active = (n: Note) => !drill || (n.t >= drill.a && n.t <= drill.b);
  const targets = printed.filter(n => {
    const id = n.t + "/" + n.k;
    if (!active(n) || unique.has(id)) return false;
    unique.add(id);
    return true;
  });
  return {landing, targets, groups:groupByTime(targets), printed: groupByTime(printed), part:part.filter(active)};
}

export type Grade = "ok" | "early" | "late" | "miss" | "bad";
export const noteId = (n: Note) => [n.t, n.k, n.h].join("/");
export type Issue = { n: Note; type:"miss" | "early" | "late" };
const epsilon = 0.00001;

export class Judge {
  readonly marks = new Map<Note, Grade>();
  readonly hits = new Set<Note>();
  private byPitch = new Map<number, Note[]>();
  private expired = 0;
  extra = 0;
  inputs = 0;
  constructor(readonly targets: Note[], readonly time: ReturnType<typeof timeline>, readonly p: Passage) {
    for (const n of targets) {
      const notes = this.byPitch.get(n.k) ?? [];
      notes.push(n);
      this.byPitch.set(n.k, notes);
    }
  }
  accept(n: Note, mark: Grade) {
    this.hits.add(n);
    this.marks.set(n, mark);
  }
  strike(k: number, ms: number): Grade | undefined {
    const list = this.byPitch.get(k) ?? [];
    let chosen: Note | undefined, distance = 200 + epsilon;
    for (let i = lastIndex(list, n => this.time.ms(n.t) < ms - 200 - epsilon) + 1; i < list.length; i++) {
      const n = list[i], dt = this.time.ms(n.t) - ms;
      if (dt > 200 + epsilon) break;
      if (this.hits.has(n) || Math.abs(dt) > distance || (chosen && Math.abs(dt) === distance)) continue;
      chosen = n;
      distance = Math.abs(dt);
    }
    if (chosen) {
      this.inputs++;
      const grade = distance <= 100 + epsilon ? "ok" : ms < this.time.ms(chosen.t) ? "early" : "late";
      this.accept(chosen, grade);
      return grade;
    }
    if (ms < this.time.ms(this.p.start) - epsilon) return;
    this.inputs++;
    if (ms < this.time.ms(this.p.end)) this.extra++;
    const index = lastIndex(this.targets, n => this.time.ms(n.t) < ms - 200) + 1;
    const first = this.targets.slice(index,index+88).find(n => !this.hits.has(n) && this.time.ms(n.t) <= ms + 200);
    if (first) this.marks.set(first,"bad");
    return "bad";
  }
  expire(ms: number, flash: (n: Note) => void) {
    while (this.expired < this.targets.length && this.time.ms(this.targets[this.expired].t) + 200 + epsilon < ms) {
      const n = this.targets[this.expired++];
      if (this.hits.has(n)) continue;
      if (!this.marks.has(n)) this.marks.set(n, "miss");
      flash(n);
    }
  }
  result() {
    const problems: Issue[] = [];
    let count=0, pitch=0, beat=0, landed=true;
    for (const n of this.targets) {
      const g = this.marks.get(n);
      if (g !== "ok") problems.push({n, type:g === "early" || g === "late" ? g : "miss"});
      if (n.t >= this.p.end) {
        if (!this.hits.has(n)) landed = false;
      } else {
        count++;
        if (this.hits.has(n)) pitch++;
        if (g === "ok") beat++;
      }
    }
    return {count,pitch,beat,landed,extra:this.extra,problems,
      stable:count > 0 && landed && pitch >= (count+this.extra)*.9 && beat >= count*.85};
  }
}

export function repeated(current: Issue[], previous: Issue[]) {
  const faults = new Map(previous.map(i => [noteId(i.n), i.type]));
  return current.find(i => faults.get(noteId(i.n)) === i.type);
}

export function excerpt({n}: Issue, groups: Group[], start: number): Section {
  const own = groups.filter(g => g.notes.some(p => p.h === n.h));
  const i = own.findIndex(g => g.t === n.t);
  const before = own[i-1]?.t ?? n.t;
  return {a: Math.max(start, Math.min(n.t-1,Math.floor(before))), b:own[i+1]?.t ?? n.t};
}
