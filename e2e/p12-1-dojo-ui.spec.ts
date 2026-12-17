import {emptyMaster} from '../src/domain/master251/model';
import {test,expect,type Page} from '@playwright/test';
import {dateKey,emptyStore,emptyItem,type Task,type DojoStore} from '../src/domain/chordDojo/store';
import {DEFAULT_MASTER251_PREFS,type Master251Prefs} from '../src/domain/master251/loopPrefs';
import {openDojo,seed,type MidiControl} from './helpers/p12';
import {learnAll,root,startTurn,statusLog,stopTurn,watchStatus} from './helpers/master251Loop';

const SHAPE:Task={kind:'shape',key:'preset:basic|close|self|any:quality:maj',quality:'maj',preset:'basic',bass:'self',review:false,roots:[0,5,2],seconds:60};
const PROGRESSION:Task={kind:'progression',key:'builtin:i-v-vi-iv:1',review:true,roots:[0],seconds:120};
export function practiceFile(task:Task=SHAPE,stage:NonNullable<DojoStore['today']>['cursor']['stage']='recall'){
 const f=emptyStore();f.knownQualities.maj={at:'2026-09-01T00:00:00.000Z',nextRecallAt:'2026-11-01T00:00:00.000Z',recallStep:0};
 f.today={date:dateKey(new Date()),tasks:[task],cursor:{taskIndex:0,stage,keyIndex:0,chordIndex:0,answerSeen:false,hints:[],tempoResults:[]},finished:false,added:[],matched:0,startedAt:new Date().toISOString()};
 if(task.kind==='progression')f.progressions[task.key]={...emptyItem(),state:'provisional',provisionalAt:'2026-09-01T00:00:00.000Z'};
 return f;
}
export async function startPractice(page:Page,f=practiceFile(),mode='midi'){
 await seed(page,f);await openDojo(page,mode);await page.getByTestId('practice-start').click();await expect(page.locator('[data-dojo-screen=practice]')).toBeVisible();
}
export const readDojo=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('loop-vault:chord-dojo-txt-jazz-v1:data')!) as DojoStore);
async function emit(page:Page,notes:number[],on=true){await page.evaluate(({notes,on})=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.emit(notes,on),{notes,on});}
async function freeKey(page:Page,key:string){await page.locator('body').evaluate(e=>{e.tabIndex=-1;e.focus({preventScroll:true});});await page.keyboard.press(key);}

test('P12.1 §1 practice MIDI settings belongs to the flow and opens settings',async({page})=>{
 await startPractice(page);await expect(page.locator('.dojo-actions').getByRole('button',{name:'MIDI 設定',exact:true})).toHaveCount(0);
 const midi=page.locator('.dojo-flow').getByRole('button',{name:'MIDI 設定',exact:true});await expect(midi).toHaveCount(1);await expect(midi).toHaveCSS('height','30px');
 await midi.click();await expect(page.getByTestId('midi-panel')).toBeVisible();await expect(page.locator('[data-dojo-screen=practice]')).toHaveCount(1);
});
for(const [width,height,font,limit] of [[1440,900,72,90],[1920,1080,96,140]])test('P12.1 §2 shape recall centered height tier '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});await startPractice(page);
 const measured=await page.locator('.dojo-center').evaluate(e=>{const r=e.getBoundingClientRect(),first=e.firstElementChild!.getBoundingClientRect(),last=e.lastElementChild!.getBoundingClientRect();return {top:first.top-r.top,bottom:r.bottom-last.bottom,scrollTop:document.getElementById('main-content')!.scrollTop};});
 console.info('P12.1 center',width,height,JSON.stringify(measured));expect(measured.scrollTop).toBe(0);expect(measured.top).toBeLessThanOrEqual(limit);expect(measured.bottom).toBeLessThanOrEqual(limit);expect(Math.abs(measured.top-measured.bottom)).toBeLessThanOrEqual(16);
 await expect(page.locator('.dojo-prompt')).toHaveCSS('font-size',font+'px');await expect(page.locator('.dojo-task-context')).toHaveCSS('gap','8px');await expect(page.locator('.dojo-keyboard svg')).toHaveCSS('height',height>1000?'150px':'128px');
});
for(const [width,height] of [[1366,768],[1280,720]])test('P12.1 §2 short screen retains whole 128px keyboard and primary '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});await startPractice(page,practiceFile(SHAPE,'see'),'no-midi');
 const measured=await page.evaluate(()=>{const main=document.getElementById('main-content')!,r=main.getBoundingClientRect(),k=document.querySelector('.dojo-keyboard svg')!.getBoundingClientRect(),b=document.querySelector('.dojo-actions .dojo-primary')!.getBoundingClientRect();return {mainTop:r.top,mainBottom:r.bottom,scrollTop:main.scrollTop,keysTop:k.top,keysBottom:k.bottom,keysHeight:k.height,primaryTop:b.top,primaryBottom:b.bottom};});
 console.info('P12.1 short',width,height,JSON.stringify(measured));expect(measured.scrollTop).toBe(0);expect(measured.keysHeight).toBe(128);expect(measured.keysTop).toBeGreaterThanOrEqual(measured.mainTop);expect(measured.keysBottom).toBeLessThanOrEqual(measured.mainBottom);
 expect(measured.primaryTop).toBeGreaterThanOrEqual(measured.mainTop);expect(measured.primaryBottom).toBeLessThanOrEqual(measured.mainBottom);
});
test('P12.1 §3 wrong shape actions start with retry and end with skip',async({page})=>{
 await startPractice(page);await emit(page,[48,60,64,68]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','false');
 await expect(page.locator('.dojo-actions button')).toHaveText(['もう一度（Enter）','お手本を聴く（L）','もう一度見る','とばす']);
});
test('P12.1 §4 seconds appear once on recall success and never on wrong or see',async({page})=>{
 await startPractice(page,practiceFile(SHAPE,'see'));await expect(page.locator('.dojo-timer')).toHaveCount(0);await emit(page,[48,60,64,67]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','true');await expect(page.locator('.dojo-feedback-row')).not.toContainText(/\d+\.\ds/);
 await emit(page,[48,60,64,67],false);await page.getByRole('button',{name:'次へ（Enter）',exact:true}).click();await expect(page.locator('.dojo-timer')).toContainText(/\d+\.\ds/);
 await emit(page,[48,60,64,68]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','false');expect((await page.locator('.dojo-feedback-row').innerText()).match(/\d+\.\ds/g)??[]).toHaveLength(0);
 await page.getByRole('button',{name:'もう一度（Enter）'}).click();await emit(page,[48,60,64,68],false);await emit(page,[48,60,64,67]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','true');expect((await page.locator('.dojo-feedback-row').innerText()).match(/\d+\.\ds/g)??[]).toHaveLength(1);
});
test('P12.1 §5 builtin automatic hint reveals the current name while score and guide stay hidden',async({page})=>{
 const f=practiceFile(PROGRESSION);f.settings.degrees=true;await startPractice(page,f);await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['1','2','3','4']);
 await expect(page.locator('.dojo-result')).toHaveText('1番目は C です。最初には戻らず続けます',{timeout:7000});await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['C','2','3','4']);await expect(page.locator('.dojo-chord-cards>button').first()).toContainText('ヒント');
 await expect(page.locator('.dojo-chord-cards>button').first().locator('small')).toHaveText(['ヒント']);await expect(page.locator('.dojo-score-scroll svg')).toBeVisible();await expect(page.locator('[data-answer-marker],[data-finger-label],[data-score-midi]')).toHaveCount(0);
 await expect.poll(async()=> (await readDojo(page)).today!.cursor.hints).toEqual([0]);expect((await readDojo(page)).today!.cursor.answerSeen).toBe(true);
 await freeKey(page,'Space');await expect(page.locator('[data-score-midi]').first()).toBeVisible();expect(await page.locator('[data-answer-marker]').count()).toBeGreaterThan(0);await expect(page.locator('.dojo-chord-cards>button').first().locator('small')).toHaveText(['ヒント','Ⅰ']);
 await emit(page,[48,60,64,67]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','true');await page.getByRole('button',{name:'次へ（Enter）',exact:true}).click();await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['1','2','3','4']);await expect(page.locator('[data-answer-marker],[data-score-midi],[data-finger-label]')).toHaveCount(0);
});
test('P12.1 §6 explicit look and audition reveal the current answer and retry clears it',async({page})=>{
 await startPractice(page);await page.getByRole('button',{name:'もう一度見る'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','true');
 await emit(page,[48,60,64,68]);await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','false');await page.getByRole('button',{name:'もう一度（Enter）'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','false');
 await page.getByRole('button',{name:'お手本を聴く（L）'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','true');
});
test('P12.1 §7 partial tempo marks numbered cards and puts two answer buttons before skip',async({page})=>{
 const f=practiceFile(PROGRESSION,'tempo');f.settings.progBpm=120;await startPractice(page,f);await page.getByRole('button',{name:'テンポで始める（Space）'}).click();const chords=[{notes:[48,60,64,67]},{notes:[43,59,62,67]},{notes:[45,60,64,67]},{notes:[41,60,64,69]}];
 for(let i=0;i<4;i++){await expect(page.locator('.dojo-chord-cards [data-current=true] strong')).toHaveText(String(i+1));if(i%2===0){await emit(page,chords[i].notes);await page.waitForTimeout(110);await emit(page,chords[i].notes,false);}}
 await expect(page.getByTestId('dojo-tempo-result')).toContainText('2/4 合いました',{timeout:10000});await expect(page.locator('.dojo-chord-cards [data-result=ok]')).toHaveCount(2);await expect(page.locator('.dojo-chord-cards [data-result=ng]')).toHaveCount(2);await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['1','2','3','4']);await expect(page.locator('.dojo-result')).toHaveAttribute('data-partial','true');
 await expect(page.locator('.dojo-actions button')).toHaveText(['結果を確認して次へ','2番目の答えを見る','4番目の答えを見る','とばす']);await expect(page.locator('.dojo-actions details')).toHaveCount(0);
 const state=await readDojo(page);expect(state.today!.cursor.tempoResults).toEqual([true,false,true,false]);expect(state.today!.taskResults![0]).toMatchObject({attempts:4,matches:2,completed:false,lastResult:false});
 await page.getByRole('button',{name:'2番目の答えを見る'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','true');await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['1','2','3','4']);await page.getByRole('button',{name:'結果を確認して次へ'}).click();await expect(page.locator('.dojo-chord-cards [data-result]')).toHaveCount(0);
});
test('P12.1 §19 composition recall has one stage label and only the freedom chip',async({page})=>{
 const task:Task={kind:'composition',key:'quality:maj',quality:'maj',roots:[0],review:true,seconds:20};await startPractice(page,practiceFile(task,'composition'));
 await expect(page.locator('.dojo-center').getByText('構成を思い出す',{exact:true})).toHaveCount(1);await expect(page.locator('.dojo-chips .dojo-chip')).toHaveText(['オクターブ・順番・一番下は自由']);
});

// ---- P29-01: the three-tab 2-5-1 Master (まわす / つかむ / ためす). The one-cell engine with pause, Ready and a
// two-beat rest is gone; the same promises are checked on the eight-beat loop and its own settings. ----
async function startMaster(page:Page,options:{readonly learned?:boolean}&Partial<Master251Prefs>={}){
 const {learned,...overrides}=options;const f=emptyStore();f.master251=emptyMaster();
 if(learned!==false)learnAll(f.master251,'learning');
 const prefs={...DEFAULT_MASTER251_PREFS,...overrides};
 await seed(page,f);
 await page.addInitScript(p=>{if(!localStorage.getItem('loop-vault:master251-prefs:v1'))localStorage.setItem('loop-vault:master251-prefs:v1',JSON.stringify(p));},prefs);
 await openDojo(page);
 await page.getByRole('button',{name:'2-5-1 Master'}).click();
 await expect(page.getByTestId('master251')).toBeVisible();
}
const keyboardTop=async(page:Page)=>Math.round((await page.locator('.master251-keyboard').boundingBox())!.y);

test('P12.1 §1 Master MIDI settings stops the loop and opens the MIDI panel',async({page})=>{
 await startMaster(page);
 await expect(page.locator('.p29-master-head').getByRole('button',{name:'MIDI 設定'})).toHaveCount(1);
 await expect(page.getByTestId('master251-midi')).toHaveCount(1);
 const box=await page.getByTestId('master251-midi').boundingBox();
 expect(box!.height, 'the MIDI chip is a real target').toBeGreaterThanOrEqual(24);
 await startTurn(page);
 await page.getByTestId('master251-midi').click();
 await expect(page.getByTestId('midi-panel')).toBeVisible();
 await expect(root(page)).toHaveAttribute('data-phase','idle');
});

for(const [width,height] of [[1440,900],[960,1032],[768,640]])test('P12.1 §8 Master header keeps one row without overlap '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});
 await startMaster(page);
 const m=await page.locator('.p29-master-head').evaluate(e=>{
  const h=e.getBoundingClientRect();
  const box=(selector:string)=>{const b=e.querySelector(selector)!.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,center:(b.top+b.bottom)/2};};
  const items=[".p29-title-cluster",".p29-mode-switch",".p29-head-right"].map(selector=>({selector,...box(selector)}));
  const overlaps:string[]=[];
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const a=items[i]!,b=items[j]!;if(a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1)overlaps.push(`${a.selector} / ${b.selector}`);}
  return {height:Math.round(h.height),overlaps,inside:items.every(i=>i.left>=h.left-1&&i.right<=h.right+1&&i.top>=h.top-1&&i.bottom<=h.bottom+1),horizontal:document.documentElement.scrollWidth-innerWidth};
 });
 console.info('P12.1 Master head',width,height,JSON.stringify(m));
 expect(m.overlaps).toEqual([]);expect(m.inside).toBe(true);expect(m.horizontal).toBe(0);
 // One compact row where there is room; at the 768 minimum the header wraps instead of overlapping.
 if(width===1440)expect(m.height).toBeLessThanOrEqual(64);
});

test('P12.1 §9 Master keyboard top never moves while the guide, an audition or a wrong chord changes',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await startMaster(page,{guide:'keys'});
 const before=await keyboardTop(page);
 for(const guide of ['chord','key','keys'] as const){await page.getByTestId(`master251-guide-${guide}`).click();await expect(root(page)).toHaveAttribute('data-guide',guide);expect(Math.abs((await keyboardTop(page))-before)).toBeLessThanOrEqual(2);}
 await page.getByTestId('master251-chord-2').click();
 expect(Math.abs((await keyboardTop(page))-before)).toBeLessThanOrEqual(2);
 await page.waitForTimeout(300);
 expect(Math.abs((await keyboardTop(page))-before)).toBeLessThanOrEqual(2);
});

test('P12.1 §10 Master never prints seconds and a wrong chord names what is wrong',async({page})=>{
 await startMaster(page,{guide:'chord',bpm:120,routeId:'single'});
 await expect(root(page)).not.toContainText(/\d+\.\ds/);
 await startTurn(page);
 await watchStatus(page);
 await expect.poll(async()=>(await statusLog(page)).length,{timeout:10_000}).toBeGreaterThan(0);
 await emit(page,[36]);
 await expect.poll(async()=>(await statusLog(page)).some(text=>/余分な音|足りない音|音域|そろいませんでした/.test(text)),{timeout:10_000}).toBe(true);
 await expect(root(page)).not.toContainText(/\d+\.\ds/);
 await stopTurn(page);
 await emit(page,[36],false);
});

test('P12.1 §11 Master Space starts and stops the loop without scrolling or moving the keyboard',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await startMaster(page,{bpm:120});
 const scrollTop=await page.locator('#main-content').evaluate(e=>e.scrollTop);
 expect(scrollTop).toBe(0);
 const before=await keyboardTop(page);
 await expect(page.locator('.p29-master-head').getByRole('button',{name:/ヒント/})).toHaveCount(0);
 await freeKey(page,'Space');
 await expect(root(page)).toHaveAttribute('data-phase','playing');
 await expect(page.locator('#main-content').evaluate(e=>e.scrollTop)).resolves.toBe(scrollTop);
 expect(await keyboardTop(page)).toBe(before);
 await freeKey(page,'Space');
 await expect(root(page)).toHaveAttribute('data-phase','idle');
 expect(await keyboardTop(page)).toBe(before);
});

test('P12.1 §18 Master flat key names use the musical glyph in the strip and the key label',async({page})=>{
 await startMaster(page);
 const strip=page.getByTestId('master251-keys12');
 await expect(strip).toContainText('E♭');
 expect(await page.getByTestId('master251-key12').evaluateAll(list=>list.map(item=>item.textContent))).toEqual(['C','D♭','D','E♭','E','F','F#','G','A♭','A','B♭','B']);
 await expect(page.locator('.p29-key-big')).toHaveText('Key C');
 await page.getByTestId('master251-tab-grab').click();
 await page.getByTestId('master251-key12').nth(3).click();
 await expect(page.locator('.p29-key-big')).toHaveText('Key E♭');
 // Key names only: the chord symbols keep the canonical spelling (Bb13 and so on).
 expect(await page.getByTestId('master251-keys12').textContent()).not.toMatch(/\b[A-G]b(\d|\b)/);
 expect(await page.locator('.p29-key-big').textContent()).not.toMatch(/\b[A-G]b(\d|\b)/);
});

// UI-01 / M251-01: a window 821px high or more gives the key bed 200px and the height left under it (up to 240px);
// a lower one keeps 128px.
for(const [width,height] of [[1280,720],[1920,1080]])test('P12.1 §9 Master keeps the whole key bed inside the window '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});
 await startMaster(page);
 const m=await page.evaluate(()=>{const box=(s:string)=>{const r=document.querySelector(s)!.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};const main=document.getElementById('main-content')!;return {main:box('#main-content'),keyboard:box('.master251-keyboard'),keys:box('.master251-keyboard svg'),banner:box('.p29-banner'),scrollTop:main.scrollTop,horizontal:main.scrollWidth-main.clientWidth};});
 console.info('P12.1 Master key bed',width,height,JSON.stringify(m));
 if(height>=821){expect(m.keys.height).toBeGreaterThanOrEqual(200);expect(m.keys.height).toBeLessThanOrEqual(240);}else expect(m.keys.height).toBe(128);
 expect(m.keys.top).toBeGreaterThanOrEqual(m.banner.bottom-1);
 expect(m.keys.top).toBeGreaterThanOrEqual(m.main.top);
 expect(m.keys.bottom).toBeLessThanOrEqual(m.main.bottom+1);
 expect(m.horizontal).toBe(0);
 expect(m.scrollTop).toBe(0);
});

test('P12.1 §12 Master at the 768x640 minimum fits without scrolling or drawing rows over each other',async({page})=>{
 await page.setViewportSize({width:768,height:640});
 await startMaster(page);
 const m=await page.evaluate(()=>{const box=(s:string)=>{const r=document.querySelector(s)!.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};const main=document.getElementById('main-content')!;return {banner:box('.p29-banner'),keyboard:box('.master251-keyboard'),scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,horizontal:main.scrollWidth-main.clientWidth,overflow:getComputedStyle(main).overflowY};});
 console.info('P12.1 Master narrow',768,640,JSON.stringify(m));
 expect(m.horizontal).toBe(0);
 expect(m.scrollTop).toBe(0);
 expect(m.overflow).toMatch(/auto|scroll/);
 expect(m.scrollHeight).toBe(m.clientHeight);
 expect(m.keyboard.bottom).toBeLessThanOrEqual(640);
 // The rows keep their own height: the key bed is never drawn on top of the chord banner.
 expect(m.keyboard.height).toBeGreaterThanOrEqual(160);
 expect(m.keyboard.top).toBeGreaterThanOrEqual(m.banner.bottom-1);
});

for(const [width,height] of [[960,1032],[768,640]])test('P12.1 §8 Master 48-cell map has no horizontal overflow at '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});
 await startMaster(page);
 await page.getByTestId('master251-tab-test').click();
 await expect(page.locator('.p29-cell')).toHaveCount(48);
 const m=await page.evaluate(()=>{const main=document.getElementById('main-content')!;const matrix=document.querySelector('.p29-matrix') as HTMLElement;return {horizontal:main.scrollWidth-main.clientWidth,matrix:matrix.scrollWidth-matrix.clientWidth,cells:document.querySelectorAll('.p29-cell').length};});
 console.info('P12.1 Master map',width,height,JSON.stringify(m));
 expect(m.horizontal).toBe(0);
 expect(m.matrix).toBeLessThanOrEqual(1);
});

test('P12.1 §13 home has the practice cards and large primary actions',async({page})=>{await openDojo(page);await expect(page.getByTestId('dojo-home')).toBeVisible();await expect(page.getByTestId('home-standard')).toBeVisible();await expect(page.getByTestId('home-drill')).toBeVisible();for(const button of await page.locator('[data-testid=dojo-home] .dojo-home-p20-primary').all())await expect(button).toHaveCSS('min-height','36px');});
test('P12.1 §14 zero task rows are dim in the expanded plan',async({page})=>{await openDojo(page);await page.getByTestId('home-today-details').click();const empty=page.locator('.dojo-home-p20-plan>div[data-empty]');expect(await empty.count()).toBeGreaterThan(0);for(const row of await empty.all())await expect(row).toHaveCSS('opacity','0.5');});
test('P12.1 §15 budget input uses minutes and keeps stored seconds',async({page})=>{const f=emptyStore();f.settings.lessonPolicy={budgetSeconds:600,reviewLimit:6};await seed(page,f);await openDojo(page);await page.getByTestId('home-today-details').click();const input=page.getByRole('spinbutton',{name:'計画の時間枠'});await expect(input).toHaveValue('10');await expect(input).toHaveAttribute('max','150');await expect(input).toHaveAttribute('step','1');await input.fill('15');await expect.poll(async()=> (await readDojo(page)).settings.lessonPolicy?.budgetSeconds).toBe(900);await expect(page.locator('.dojo-budget-summary')).toContainText(/今の計画：約\d+分・確認 \d\/6/);await expect(page.locator('.dojo-home-p20-budget')).not.toContainText('秒');await expect(page.locator('.dojo-theme>small')).toContainText(/目安 約\d+分 \/ 上限15分/);await expect(page.locator('.dojo-theme>small')).not.toContainText('秒');});
test('P12.1 §16 builtins starts through the home card',async({page})=>{await openDojo(page);await page.getByRole('button',{name:'定番の進行',exact:true}).click();await page.locator('.dojo-list .dojo-card').filter({has:page.getByRole('heading',{name:'I–V–vi–IV',exact:true})}).getByRole('button', { name: / を練習する$/ }).click();await expect(page.locator('[data-dojo-screen=practice]')).toBeVisible();await expect(page.locator('.dojo-chord-cards strong')).toHaveText(['C','G','Am7','Fmaj7']);});for(const added of [false,true])test('P12.1 §17 finish shows vocabulary first and preserves the closed execution log '+(added?'added':'empty'),async({page})=>{
 await page.setViewportSize({width:1440,height:900});const f=practiceFile();if(added)f.today!.added=[SHAPE.key];await startPractice(page,f,'no-midi');await page.getByRole('button',{name:'とばす',exact:true}).click();const finish=page.locator('.dojo-finish');await expect(finish.locator('h1')).toHaveText('今日、自分の語彙に増えたもの');await expect(finish.locator('.dojo-finish-log')).not.toHaveAttribute('open');await expect(finish.locator('.dojo-finish-summary')).not.toContainText('今回の確認完了');if(!added)await expect(finish.locator('.dojo-vocab')).toHaveText('今回は新しく増えたものはありません。詳しい記録は下で見られます。');else await expect(finish.locator('.dojo-added')).toHaveCount(1);
 const m=await page.evaluate(()=>{const main=document.getElementById('main-content')!,r=main.getBoundingClientRect();return {top:r.top,bottom:r.bottom,scrollTop:main.scrollTop,parts:[...document.querySelectorAll('.dojo-finish>h1,.dojo-vocab,.dojo-finish>.dojo-actions button')].map(e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom};})};});console.info('P12.1 initial finish',added,JSON.stringify(m));expect(m.scrollTop).toBe(0);for(const b of m.parts){expect(b.top).toBeGreaterThanOrEqual(m.top);expect(b.bottom).toBeLessThanOrEqual(m.bottom);}
 await finish.locator('.dojo-finish-log>summary').click();await expect(page.getByTestId('dojo-lesson-summary').getByRole('heading',{name:'今回の練習',exact:true})).toHaveJSProperty('tagName','H2');await expect(page.getByTestId('dojo-lesson-summary').locator('[data-task-outcome=skipped]')).toHaveCount(1);expect((await readDojo(page)).today!.taskResults![0].skipped).toBe(true);
});
