import {test,expect,type Page} from '@playwright/test';
import {emptyStore,emptyItem} from '../src/domain/chordDojo/store';
import {type MidiControl,waitForP104Fixture} from './helpers/p12';
import {homeFixture} from './helpers/p12DojoHome';
import {openMaster,root,startTurn,stopTurn} from './helpers/master251Loop';

async function layout(page:Page){
 // P25 T3: measure the practice screen only once its parts are on the page (a screen change can still be under way).
 for(const selector of ['.dojo-center','.dojo-score','.dojo-keyboard svg','.dojo-center .dojo-actions'])await expect(page.locator(selector).first()).toBeAttached();
 const boxes=await page.evaluate(()=>{
  const rect=(selector:string)=>{const e=document.querySelector(selector)! as HTMLElement,r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,scrollTop:e.scrollTop,overflow:e.scrollHeight-e.clientHeight};};
  return {main:rect('#main-content'),task:rect('.dojo-center'),score:rect('.dojo-score'),keyboard:rect('.dojo-keyboard'),keys:rect('.dojo-keyboard svg'),actions:rect('.dojo-center .dojo-actions')};
 });
 expect(boxes.main.scrollTop).toBe(0);expect(boxes.main.overflow).toBeLessThanOrEqual(1);expect(boxes.task.overflow).toBeLessThanOrEqual(1);
 expect(boxes.score.top).toBeGreaterThanOrEqual(boxes.task.bottom-1);expect(boxes.keyboard.top).toBeCloseTo(boxes.score.bottom,0);
 expect(boxes.keys.height).toBe(128);expect(boxes.keys.top).toBeGreaterThanOrEqual(boxes.main.top);expect(boxes.keys.bottom).toBeLessThanOrEqual(boxes.main.bottom);
 expect(boxes.actions.top).toBeGreaterThanOrEqual(boxes.task.top);expect(boxes.actions.bottom).toBeLessThanOrEqual(boxes.task.bottom);
 for(const button of await page.locator('.dojo-center .dojo-actions button').all()){if(!await button.isVisible())continue;const b=await button.boundingBox();expect(b).not.toBeNull();expect(b!.y+b!.height).toBeLessThanOrEqual(boxes.task.bottom+1);}
 return boxes.keys.top;
}
async function hidden(page:Page){await expect(page.locator('[data-score-midi],[data-finger-label],[data-answer-marker]')).toHaveCount(0);await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','false');}

/**
 * P29-01: the 2-5-1 Master has its own one-screen layout now (no task/score/actions rows), so it is measured on its
 * own parts: the main scroller, the chord banner and the key bed.
 */
async function masterLayout(page:Page){
 await expect(root(page)).toBeVisible();
 await expect(page.locator('.master251-keyboard svg')).toBeAttached();
 const boxes=await page.evaluate(()=>{
  const rect=(selector:string)=>{const e=document.querySelector(selector)!;const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,scrollTop:e.scrollTop,overflow:e.scrollHeight-e.clientHeight};};
  return {main:rect('#main-content'),banner:rect('.p29-banner'),keyboard:rect('.master251-keyboard'),keys:rect('.master251-keyboard svg'),horizontal:document.documentElement.scrollWidth-innerWidth,tall:innerHeight>=821};
 });
 expect(boxes.main.scrollTop).toBe(0);
 expect(boxes.main.overflow).toBeLessThanOrEqual(1);
 expect(boxes.horizontal).toBe(0);
 // UI-01 / M251-01: a window 821px high or more gives the key bed 200px and the height left under it (up to 240px,
 // useStageFit); a lower one keeps 128px.
 if(boxes.tall){expect(boxes.keys.height).toBeGreaterThanOrEqual(200);expect(boxes.keys.height).toBeLessThanOrEqual(240);}else expect(boxes.keys.height).toBe(128);
 expect(boxes.keys.top).toBeGreaterThanOrEqual(boxes.banner.bottom-1);
 expect(boxes.keys.top).toBeGreaterThanOrEqual(boxes.main.top);
 expect(boxes.keys.bottom).toBeLessThanOrEqual(boxes.main.bottom+1);
 expect(boxes.keyboard.overflow).toBeLessThanOrEqual(1);
 return boxes.keys.top;
}

for(const [width,height] of [[1440,900],[1366,768],[1280,720]]){
 test(`vertical Dojo ${width}x${height} keeps input and actions visible through learning and feedback`,async({page})=>{
  await page.setViewportSize({width,height});await page.goto('/?p12=no-midi&p104=theme');await waitForP104Fixture(page);await page.locator('[data-nav="chord-dojo"]').click();await page.getByTestId('practice-start').click();await expect(page.locator('.dojo-flow-step').first()).toContainText('復習');const top=await layout(page);
  const success=async()=>{await page.getByRole('button',{name:'弾けた（Y）'}).click();await page.getByRole('button',{name:'次へ（Enter）',exact:true}).click();};
  await success();expect(await layout(page)).toBe(top);await success();expect(await layout(page)).toBe(top);await hidden(page);
  await page.getByRole('button',{name:'答えを見る（Space）'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','true');expect(await layout(page)).toBe(top);
  const notes=await page.locator('[data-score-midi]').evaluateAll(es=>es.map(e=>Number(e.getAttribute('data-score-midi'))));
  await page.evaluate(async()=>{await (window as typeof window&{__p12Midi:MidiControl}).__p12Midi.connect();});
  await page.evaluate(notes=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.emit([...notes.slice(0,-1),notes.at(-1)!+1]),notes);
  await expect(page.locator('.dojo-result')).toHaveAttribute('data-ok','false');expect(await layout(page)).toBe(top);
 });
 test(`vertical Master ${width}x${height} keeps the key bed at one position through guide audition and stop`,async({page})=>{
  test.setTimeout(60_000);
  await page.setViewportSize({width,height});
  await openMaster(page,{prefs:{bpm:120,routeId:'single'}});
  const top=await masterLayout(page);
  // The guide never changes the height of the screen: only which answer is drawn changes.
  for(const guide of ['chord','key','keys'] as const){await page.getByTestId(`master251-guide-${guide}`).click();await expect(root(page)).toHaveAttribute('data-guide',guide);expect(Math.abs((await masterLayout(page))-top)).toBeLessThanOrEqual(2);}
  // An audition and the loop both stay inside the same rows.
  await page.getByTestId('master251-chord-1').click();expect(Math.abs((await masterLayout(page))-top)).toBeLessThanOrEqual(2);
  await startTurn(page);await page.waitForTimeout(500);expect(Math.abs((await masterLayout(page))-top)).toBeLessThanOrEqual(2);
  await stopTurn(page);expect(Math.abs((await masterLayout(page))-top)).toBeLessThanOrEqual(2);
  // Leaving the screen returns to the Chord Dojo home, which keeps its own layout.
  await page.getByTestId('dojo-back').click();await expect(page.getByTestId('master251')).toHaveCount(0);
  await expect(page.getByTestId('practice-start')).toBeVisible();
 });
}

for(const [width,height] of [[1440,900],[1366,768],[1280,720]])test(`vertical Master map ${width}x${height} keeps the 48 cells and the one-key test on screen`,async({page})=>{
 test.setTimeout(60_000);
 await page.setViewportSize({width,height});
 await openMaster(page,{prefs:{bpm:120}});
 await page.getByTestId('master251-tab-test').click();
 await expect(page.locator('.p29-cell')).toHaveCount(48);
 const map=await page.evaluate(()=>{const main=document.getElementById('main-content')!;const matrix=document.querySelector('.p29-matrix') as HTMLElement;return {scrollTop:main.scrollTop,overflow:main.scrollHeight-main.clientHeight,horizontal:main.scrollWidth-main.clientWidth,matrix:matrix.scrollWidth-matrix.clientWidth};});
 expect(map.horizontal).toBe(0);expect(map.matrix).toBeLessThanOrEqual(1);expect(map.scrollTop).toBe(0);
 await page.getByTestId('master251-matrix-A:0').click();
 await expect(page.getByTestId('master251-test-beats')).toBeVisible();
 await expect(page.getByTestId('master251-test-title')).toContainText('Side A');
 const top=await masterLayout(page);
 await page.getByTestId('master251-test-cancel').click();
 await expect(page.locator('.p29-cell')).toHaveCount(48);
 await expect(page.getByTestId('master251-test-beats')).toHaveCount(0);
 expect(top).toBeGreaterThan(0);
});

test('Master ためす map and its one-key test are reachable with the keyboard and never write a record',async({page})=>{
 await page.setViewportSize({width:1280,height:720});
 await openMaster(page,{prefs:{bpm:120,guide:'chord'}});
 await page.getByTestId('master251-tab-test').click();
 const cell=page.getByTestId('master251-matrix-B:4');
 await cell.focus();
 await page.keyboard.press('Enter');
 await expect(root(page)).toHaveAttribute('data-cell','B:4');
 await expect(root(page)).toHaveAttribute('data-phase','test');
 await expect(page.getByTestId('master251-test-title')).toContainText('Side B');
 // Cancelling returns to the same map without touching the record or the まわす settings.
 const before=await page.evaluate(()=>localStorage.getItem('loop-vault:master251-prefs:v1'));
 await page.getByTestId('master251-test-cancel').click();
 await expect(page.locator('.p29-cell')).toHaveCount(48);
 await expect(cell).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('loop-vault:master251-prefs:v1'))).toBe(before);
 expect(await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('loop-vault:chord-dojo-txt-jazz-v1:data')!).master251.cells).reduce((sum:number,c:unknown)=>sum+(c as {attempts:number}).attempts,0))).toBe(0);
});

for(const [width,height] of [[1440,900],[1366,768],[1280,720]])test(`vertical Tempo result ${width}x${height} keeps confirmation and failed-code controls visible`,async({page})=>{
 await page.setViewportSize({width,height});const f=emptyStore();f.settings.progBpm=240;f.progressions['builtin:i-v-vi-iv:1']={...emptyItem(),state:'provisional'};f.today={date:new Date().toLocaleDateString('en-CA'),tasks:[{kind:'progression',key:'builtin:i-v-vi-iv:1',review:true,roots:[0],seconds:120}],cursor:{taskIndex:0,stage:'tempo',keyIndex:0,chordIndex:0,answerSeen:false,hints:[],tempoResults:[]},finished:false,added:[],matched:0,startedAt:new Date().toISOString()};
 await page.addInitScript(f=>localStorage.setItem('loop-vault:chord-dojo-txt-jazz-v1:data',JSON.stringify(f)),f);await page.goto('/?p12=midi');await page.locator('[data-nav="chord-dojo"]').click();await page.evaluate(async()=>{await (window as typeof window&{__p12Midi:MidiControl}).__p12Midi.connect();});await page.getByTestId('practice-start').click();const top=await layout(page);await page.getByRole('button',{name:'テンポで始める（Space）'}).click();await expect(page.getByTestId('dojo-tempo-result').getByRole('status')).toContainText('0/4 合いました',{timeout:12000});expect(await layout(page)).toBe(top);await expect(page.getByRole('button',{name:'結果を確認して次へ'})).toBeVisible();await page.locator('.dojo-tempo-result>summary').click();await page.getByRole('button',{name:'1番目の答えを見る'}).click();await expect(page.getByTestId('dojo-score')).toHaveAttribute('data-score-visible','true');
});

// Navigation owns scroll restoration. No test resets the scroll before measuring.
test('Dojo restores the initial practice and home position after a scrolled lesson and record',async({page})=>{
 await page.setViewportSize({width:1280,height:720});const f=homeFixture('many');await page.addInitScript(f=>localStorage.setItem('loop-vault:chord-dojo-txt-jazz-v1:data',JSON.stringify(f)),f);await page.goto('/?p12=no-midi&p104=theme');await waitForP104Fixture(page);await page.locator('[data-nav="chord-dojo"]').click();await page.getByTestId('home-today-details').click();
 const main=page.locator('#main-content');
 // The current Home packs the opened record more tightly. Start from a real scroll, then
 // reach all the way to the available end rather than require 100px even when just 94px exists.
 const homeOverflow=await main.evaluate(e=>e.scrollHeight-e.clientHeight);
 expect(homeOverflow).toBeGreaterThan(0);
 await main.hover({position:{x:300,y:300}});await page.mouse.wheel(0,900);
 await expect.poll(()=>main.evaluate(e=>e.scrollTop)).toBeGreaterThanOrEqual(homeOverflow-1);
 await page.getByTestId('practice-start').click();await expect(page.locator('[data-dojo-screen=practice]')).toBeVisible();await layout(page);
 await page.setViewportSize({width:480,height:720});await page.locator('.dojo-practice-records>summary').click();await main.hover({position:{x:120,y:300}});await page.mouse.wheel(0,1200);await expect.poll(()=>main.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);await page.locator('body').evaluate(e=>e.focus({preventScroll:true}));await page.keyboard.press('Escape');await page.keyboard.press('Escape');/* P12.4-01: the first Esc closes the open record panel, the next goes back */await expect(page.getByTestId('practice-start')).toBeVisible();await expect.poll(()=>main.evaluate(e=>e.scrollTop)).toBe(0);
 // P29-01: the 2-5-1 Master has no record panel, so its one way out of the practice is the first Escape.
 await page.setViewportSize({width:768,height:640});await page.evaluate(async()=>{await (window as typeof window&{__p12Midi:MidiControl}).__p12Midi.connect();});await page.getByRole('button',{name:'2-5-1 Master'}).click();await expect(page.getByTestId('master251')).toBeVisible();
 await page.locator('body').evaluate(e=>e.focus({preventScroll:true}));await page.keyboard.press('Escape');
 await expect(page.getByTestId('master251')).toHaveCount(0);await expect(page.getByTestId('practice-start')).toBeVisible();await expect.poll(()=>main.evaluate(e=>e.scrollTop)).toBe(0);await page.setViewportSize({width:1280,height:720});await page.getByTestId('practice-start').click();await layout(page);
});

for(const [width,height,zoom] of [[1440,900,1],[1366,768,1],[1280,720,1],[768,640,1],[480,720,1],[1366,768,2]])test.skip(`Grand Staff ${width}x${height} zoom ${zoom} reaches every extreme note accidental and finger`,async({page})=>{
 await page.setViewportSize({width,height});const f=emptyStore(),notes=[36,48,55,60,61,72,84],key='notes:'+notes.join(',');f.voicings[key]={...emptyItem(),notes,occurrences:[{progressionId:'synthetic',chordId:'synthetic',source:'custom',harmony:{root:0,quality:'maj',symbol:'C'},seenAt:new Date().toISOString()}]};f.today={date:new Date().toLocaleDateString('en-CA'),tasks:[{kind:'voicing',key,review:false,roots:[0],seconds:40}],cursor:{taskIndex:0,stage:'see',keyIndex:0,chordIndex:0,answerSeen:false,hints:[],tempoResults:[]},finished:false,added:[],matched:0};await page.addInitScript(f=>localStorage.setItem('loop-vault:chord-dojo-txt-jazz-v1:data',JSON.stringify(f)),f);await page.goto('/?p12=no-midi');await page.locator('[data-nav="chord-dojo"]').click();await page.getByTestId('practice-start').click();if(zoom===2)await page.evaluate(()=>{document.documentElement.style.zoom='2';});if(width>=1280&&zoom===1)await layout(page);
 const score=page.getByRole('region',{name:'譜面のスクロール'});await score.scrollIntoViewIfNeeded();
 const groups=page.locator('[data-score-midi]');expect(await groups.count()).toBe(notes.length);expect(await score.locator('.dojo-score-finger').count()).toBeGreaterThan(0);expect(await score.locator('text').filter({hasText:/[♭♯]/}).count()).toBeGreaterThan(0);
 for(const group of await page.locator('.dojo-score-note>ellipse,.dojo-score-accidental,.dojo-score-finger').all()){await group.evaluate(e=>{const host=e.closest('.dojo-score-scroll')!;const r=e.getBoundingClientRect(),h=host.getBoundingClientRect();host.scrollLeft+=(r.left+r.right-h.left-h.right)/2;host.scrollTop+=(r.top+r.bottom-h.top-h.bottom)/2;});const n=(await group.boundingBox())!,c=(await score.boundingBox())!;expect(n.x).toBeGreaterThanOrEqual(c.x-2);expect(n.x+n.width).toBeLessThanOrEqual(c.x+c.width+2);expect(n.y).toBeGreaterThanOrEqual(c.y-2);expect(n.y+n.height).toBeLessThanOrEqual(c.y+c.height+2);}
});
