import {describe,expect,it} from 'vitest';
import {firstTryStats,promptPitches,chordToneNames,FIFTHS,MAJOR_KEYS,RANDOM_KEY,averageMs,bestKey,chordQuestion,countsForBest,DEFAULT_PREFS,freshAttempt,isWeak,newQuestion,press,readQuestion,reviewCandidates,stepOf,takeDue,written,type Attempt,type QuickLog,type QuickQuestion} from './quickModel';

/** A repeatable random for the generators. */
function seeded(seed:number){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/2**32;};}
const playAll=(q:QuickQuestion,notes:readonly number[],start:Attempt=freshAttempt())=>notes.reduce<{attempt:Attempt;results:string[]}>((acc,n)=>{const r=press(q,acc.attempt,n);return {attempt:r.attempt,results:[...acc.results,r.result]};},{attempt:start,results:[]});

describe('コード即応 judging',()=>{
 const dm7=chordQuestion(0,Math.random,2,'m7');
 it('plays a close root-position chord across the B/C boundary in all keys',()=>{
  for(let root=0;root<12;root++)for(const quality of ['','m','maj7','m7','7'] as const){
   const q=chordQuestion(0,Math.random,root,quality);
   const notes=promptPitches(q);
   expect(notes.map(p=>p%12)).toEqual(q.groups[0]);
   expect(notes[notes.length-1]!-notes[0]!).toBeLessThan(12);
   expect(notes).toEqual([...notes].sort((a,b)=>a-b));
  }
 });
 it('Dm7 is D F A C in any order, octave and inversion',()=>{
  expect(dm7.label).toBe('Dm7');
  expect(playAll(dm7,[53,57,60,62]).attempt.done).toBe(true);
  expect(playAll(dm7,[62,65,69,72]).results[3]).toBe('done');
 });
 it('doubling a note does not count twice; a missing C is not right',()=>{
  const r=playAll(dm7,[62,74,65,69,81]);
  expect(r.attempt.done).toBe(false);
  expect(r.attempt.seen).toEqual([2,5,9]);
  expect(playAll(dm7,[60],r.attempt).attempt.done).toBe(true);
 });
 it('a C♯ instead of C is a miss and the chord starts again',()=>{
  const r=playAll(dm7,[62,65,69,61]);
  expect(r.results[r.results.length-1]).toBe('wrong');
  expect(r.attempt).toMatchObject({seen:[],errors:1,wrong:61,done:false});
  expect(playAll(dm7,[62,65,69,72],r.attempt).attempt).toMatchObject({done:true,errors:1});
 });
 it('a press after the answer is ignored (no second right answer)',()=>{
  const done=playAll(dm7,[62,65,69,72]).attempt;
  expect(press(dm7,done,62).result).toBe('ignored');
 });
 it('the hint spells the tones from the root letter',()=>{
  expect(chordToneNames(chordQuestion(0,Math.random,3,'m'))).toEqual(['E♭','G♭','B♭']);
  expect(chordToneNames(chordQuestion(0,Math.random,6,'m7'))).toEqual(['F♯','A','C♯','E']);
  expect(chordToneNames(chordQuestion(0,Math.random,1,'maj7'))).toEqual(['D♭','F','A♭','C']);
  expect(chordToneNames(chordQuestion(0,Math.random,11,'7'))).toEqual(['B','D♯','F♯','A']);
 });
 it('the levels ask only their own kinds and never the same chord twice in a row',()=>{
  const random=seeded(3);
  for(let i=0;i<200;i++){expect(['','m']).toContain(chordQuestion(1,random).quality);expect(['maj7','m7','7']).toContain(chordQuestion(2,random).quality);}
  let previous:QuickQuestion|undefined;
  for(let i=0;i<300;i++){const q=newQuestion('chord',DEFAULT_PREFS,random,previous);expect(q.id).not.toBe(previous?.id);previous=q;}
 });
});

describe('譜読み spelling and judging',()=>{
 const B_FLAT=MAJOR_KEYS.indexOf('B♭'),F_SHARP=MAJOR_KEYS.indexOf('F♯');
 it('B♭ major: written B3 is B♭3 = 58; C major B3 is 59',()=>{
  expect(written(stepOf(6,3),B_FLAT)).toMatchObject({name:'B♭3',midi:58});
  expect(written(stepOf(6,3),0)).toMatchObject({name:'B3',midi:59});
  expect(written(stepOf(2,4),B_FLAT)).toMatchObject({name:'E♭4',midi:63});
 });
 it('F♯ major: E♯4 is MIDI 65 (the F4 key) and keeps its name',()=>{
  expect(written(stepOf(2,4),F_SHARP)).toMatchObject({name:'E♯4',midi:65});
  expect(written(stepOf(3,4),F_SHARP)).toMatchObject({name:'F♯4',midi:66});
 });
 it('every key spells its own seven letters with only its signature',()=>{
  for(let key=0;key<12;key++){
   const scale=Array.from({length:7},(_,i)=>written(stepOf(i,4),key));
   const marks=scale.filter(n=>n.alter!==0);
   expect(marks.length).toBe(Math.abs(FIFTHS[key]));
   expect(marks.every(n=>Math.sign(n.alter)===Math.sign(FIFTHS[key]))).toBe(true);
   // the pitch classes are a major scale of the key's tonic
   const tonic=scale.find(n=>n.name.startsWith(MAJOR_KEYS[key]!))!.midi%12;
   expect(new Set(scale.map(n=>(n.midi-tonic+120)%12))).toEqual(new Set([0,2,4,5,7,9,11]));
  }
 });
 it('the octave counts: B♭4 (70) is not B♭3 (58), and B3 (59) is a miss in B♭ major',()=>{
  const q=readQuestion({level:0,staff:1,key:B_FLAT},seeded(1));
  const target=q.groups[0]![0]!;
  expect(press(q,freshAttempt(),target+12).result).toBe('wrong');
  expect(press(q,freshAttempt(),target).result).toBe('done');
 });
 it('12 keys × 3 staves × 3 kinds: notes, staff and answers agree',()=>{
  const random=seeded(7);
  for(let key=0;key<12;key++)for(const staff of [0,1,2] as const)for(const level of [0,1,2] as const)for(let i=0;i<6;i++){
   const q=readQuestion({level,staff,key},random);
   expect(q.key).toBe(key);
   expect(q.positions.length).toBe(level===2?8:1);
   q.positions.forEach((p,j)=>{
    expect(q.groups[j]).toEqual(p.notes.map(n=>n.midi));
    for(const n of p.notes){expect(n).toEqual(written(n.step,key));expect(n.step>=stepOf(0,3)&&n.step<=stepOf(2,5)).toBe(true);}
    if(staff===1)expect(p.treble).toBe(true);
    if(staff===2)expect(p.treble).toBe(false);
    // a position sits on its own staff: treble from C4 up, bass up to D4
    expect(p.notes.every(n=>p.treble?n.step>=stepOf(0,4):n.step<=stepOf(1,4))).toBe(true);
   });
   if(level===1)expect(q.positions[0]!.notes.length).toBeGreaterThanOrEqual(2);
   if(level===2&&staff===0)expect(q.positions.map(p=>p.treble)).toEqual([true,true,true,true,false,false,false,false]);
   if(key!==0&&level===2)expect(q.positions.some(p=>p.notes.some(n=>n.alter!==0))).toBe(true);
  }
 });
 it('12調ランダム changes key per question, never the same key twice in a row',()=>{
  const random=seeded(11);let previous:number|undefined;const seen=new Set<number>();
  for(let i=0;i<120;i++){const q=readQuestion({level:2,staff:0,key:RANDOM_KEY},random,previous);expect(q.key).not.toBe(previous);seen.add(q.key);previous=q.key;}
  expect(seen.size).toBe(12);
 });
 it('a phrase is played left to right: a miss restarts the position, solved positions stay',()=>{
  const q=readQuestion({level:2,staff:0,key:0},seeded(5));
  const first=q.groups.slice(0,3).flat();
  let r=playAll(q,first);
  expect(r.attempt.index).toBe(3);
  r=playAll(q,[q.groups[3]![0]!+1],r.attempt);
  expect(r.attempt).toMatchObject({index:3,errors:1});
  r=playAll(q,q.groups.slice(3).flat(),r.attempt);
  expect(r.attempt.done).toBe(true);
 });
});

describe('the round',()=>{
 const q=(id:string,positions=1):QuickQuestion=>({kind:'read',id,label:id,key:0,level:positions>1?2:0,staff:0,positions:[],groups:Array.from({length:positions},()=>[60])});
 const log=(over:Partial<QuickLog>&{q:QuickQuestion}):QuickLog=>({ms:1000,skipped:false,errors:0,hint:false,...over});
 it('counts first tries by question, independently of speed and the personal best',()=>{
  const hit=log({q:q('phrase',8),ms:25000});
  expect(firstTryStats([]).rate).toBeUndefined();
  expect(firstTryStats([hit,hit,{...hit,errors:2},{...hit,hint:true},{...hit,skipped:true},hit,
    {...hit,unfinished:true,skipped:true}])).toEqual({total:6,clean:3,streak:1,longest:2,rate:50,record:undefined});
 });
 it('requires five completed questions and awards only the earned record tier',()=>{
  const ok=log({q:q('c')}),miss={...ok,errors:1};
  const grade=(hits:number,rest:number)=>firstTryStats([...Array(hits).fill(ok),...Array(rest).fill(miss)]).record;
  expect(grade(4,0)).toBeUndefined();
  expect(grade(5,0)).toBe('PERFECT');
  expect(grade(9,1)).toBe('GOLD');
  expect(grade(4,1)).toBe('SILVER');
  expect(grade(3,1)).toBeUndefined();
 });
 it('平均／音 is the right answers\' time over their positions; passes are left out; none is undefined',()=>{
  expect(averageMs([])).toBeUndefined();
  expect(averageMs([log({q:q('a'),skipped:true})])).toBeUndefined();
  expect(averageMs([log({q:q('p',8),ms:8000}),log({q:q('s'),ms:2000}),log({q:q('x'),ms:99999,skipped:true})])).toBe(10000/9);
 });
 it('weak: a miss, a hint, a pass, or slower than the suggested time (still right)',()=>{
  expect(isWeak(log({q:q('a')}))).toBe(false);
  expect(isWeak(log({q:q('a'),errors:1}))).toBe(true);
  expect(isWeak(log({q:q('a'),hint:true}))).toBe(true);
  expect(isWeak(log({q:q('a'),skipped:true}))).toBe(true);
  expect(isWeak(log({q:q('a'),ms:1500}))).toBe(true);
  expect(isWeak(log({q:q('p',8),ms:8*1400}))).toBe(false);
  expect(isWeak(log({q:{...chordQuestion(0,Math.random,0,'')},ms:2500}))).toBe(true);
 });
 it('review candidates: one per question, passes first, then the slowest',()=>{
  const list=reviewCandidates([log({q:q('a'),ms:3000}),log({q:q('b'),skipped:true,ms:500}),log({q:q('a'),ms:5000}),log({q:q('c'),ms:100})]);
  expect(list.map(l=>`${l.q.id}:${l.ms}`)).toEqual(['b:500','a:5000']);
 });
 it('a weak question comes back after two others, never right after itself',()=>{
  const a=q('a');
  expect(takeDue([{at:3,q:a}],2).q).toBeUndefined();
  expect(takeDue([{at:3,q:a}],3,a).q).toBeUndefined();
  const taken=takeDue([{at:3,q:a}],3,q('z'));
  expect(taken.q).toBe(a);expect(taken.due).toEqual([]);
 });
 it('自己ベスト keys and the rule of what counts',()=>{
  expect(bestKey('chord',DEFAULT_PREFS)).toBe('chord/60/0');
  expect(bestKey('read',{...DEFAULT_PREFS,read:{secs:30,level:1,staff:2,key:10}})).toBe('read/30/1/2/10');
  expect(countsForBest({full:true,review:false,logs:[]})).toBe(true);
  expect(countsForBest({full:false,review:false,logs:[]})).toBe(false);
  expect(countsForBest({full:true,review:true,logs:[]})).toBe(false);
  expect(countsForBest({full:true,review:false,logs:[log({q:q('a'),hint:true})]})).toBe(false);
 });
});
