import { expect, test, type Locator } from '@playwright/test';
import { attemptsByCell, emit, openMaster, playLap, releaseAll, root, setCell } from './helpers/master251Loop';

const CELL='A:0', AT='2026-10-01T00:00:00.000Z';
const masks='[data-studio-guide],[data-finger-label],[data-score-midi],[data-answer-marker],.keys-roll-note';
const box=(target:Locator)=>target.evaluate(el=>{
 const rect=el.getBoundingClientRect();
 const clips=(v:string)=>/^(auto|scroll|hidden|clip)$/.test(v);
 let l=0,t=0,r=innerWidth,b=innerHeight;
 for(let a=el.parentElement;a;a=a.parentElement){
  const s=getComputedStyle(a),x=a.getBoundingClientRect();
  if(clips(s.overflowX)){l=Math.max(l,x.left+a.clientLeft);r=Math.min(r,x.left+a.clientLeft+a.clientWidth);}
  if(clips(s.overflowY)){t=Math.max(t,x.top+a.clientTop);b=Math.min(b,x.top+a.clientTop+a.clientHeight);}
 }
 return {x:rect.x,y:rect.y,w:rect.width,h:rect.height,clip:Math.max(0,l-rect.left,rect.right-r,t-rect.top,rect.bottom-b)};
});
for(const size of [{width:1440,height:900},{width:768,height:640},
 {width:1280,height:720},{width:1366,height:768},{width:1920,height:1080},
 {width:1024,height:768},{width:1152,height:864},{width:768,height:720}]){
 test(`Paper Master ${size.width}×${size.height}: centered result over fixed masked three-card desk, inert backdrop and physical dismissal`,async({page},info)=>{
  await page.setViewportSize(size);
  await page.addInitScript(()=>localStorage.setItem('loop-vault:app-skin:v1','paper'));
  await openMaster(page,{link:'test',prefs:{guide:'chord',bpm:100,routeId:'single',clickOn:false,modelSoundOn:false},
   master:master=>setCell(master,CELL,{status:'passed',learnedAt:AT,lastAt:AT,attempts:1,successes:1,recent:[{at:AT,usedHint:false,ok:true,recallSec:.45}]})});
  const view=root(page),cell=view.getByTestId('master251-matrix-'+CELL);
  const stored=await attemptsByCell(page);
  await cell.click();
  await expect(view).toHaveAttribute('data-test-state','ready');
  const keyboard=view.getByTestId('master251-test-keyboard').locator('svg').first();
  const cards=view.getByTestId('master251-chords').locator('.p29-chord');
  const beat=view.getByTestId('master251-test-beats');
  await expect(cards).toHaveCount(3);
  await expect.poll(async()=>(await box(keyboard)).clip).toBeLessThanOrEqual(1);
  const before=await box(keyboard);
  const slots=await Promise.all((await cards.all()).map(box));
  await view.getByTestId('master251-test-start').press('Space');
  const played=await playLap(page);
  await releaseAll(page,played);
  const dialog=page.getByRole('dialog',{name:/1回テスト.*結果/});
  await expect(dialog).toBeVisible({timeout:15000});
  await expect(dialog).toHaveAttribute('aria-modal','true');
  await expect(dialog.getByTestId('master251-test-record-status')).toHaveAttribute('data-save-state','saved');
  await expect(dialog).toContainText('3つとも揃いました');
  await expect.poll(()=>attemptsByCell(page)).toEqual({...stored,[CELL]:stored[CELL]!+1});
  const map=dialog.getByRole('button',{name:'マップに戻る',exact:true});
  const x=dialog.getByRole('button',{name:'閉じる',exact:true});
  await expect(map).toBeFocused();
  expect(await view.evaluate(el=>el instanceof HTMLElement&&el.inert)).toBe(true);
  expect(await box(keyboard)).toEqual(before);
  expect(await Promise.all((await cards.all()).map(box))).toEqual(slots);
  await expect(cards.locator('b')).toHaveText(['Dm9','G13','Cmaj13']);
  await expect(view.locator(masks)).toHaveCount(0);
  await expect(beat.locator('[data-current]')).toHaveCount(0);
  await expect(cards.and(view.locator('[data-hit="true"]'))).toHaveCount(3);
  const d=await box(dialog);
  expect(d.clip).toBeLessThanOrEqual(1);
  expect(Math.abs(d.x+d.w/2-size.width/2)).toBeLessThanOrEqual(1);
  expect(Math.abs(d.y+d.h/2-size.height/2)).toBeLessThanOrEqual(1);
  expect(d.y+d.h).toBeLessThanOrEqual(before.y);
  const snapshot=()=>keyboard.locator('[data-midi-note]').evaluateAll(elements=>elements.map(el=>el.getAttribute('data-visual-state')));
  const frozen=await snapshot();
  await emit(page,[66],true);
  expect(await snapshot()).toEqual(frozen);
  await emit(page,[66],false);
  await cards.first().evaluate(el=>(el as HTMLElement).focus());
  await expect(map).toBeFocused();
  await page.keyboard.press('Tab');await expect(x).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(map).toBeFocused();
  await page.screenshot({path:info.outputPath('master-251-terminal-dialog.png')});
  if(size.width===1440)await page.keyboard.press('Escape');
  else await x.click();
  await expect(dialog).toHaveCount(0);
  await expect(view.getByTestId('master251-matrix')).toBeVisible();
  await expect(cell).toBeFocused();
  expect(await view.evaluate(el=>el instanceof HTMLElement&&el.inert)).toBe(false);
  expect(await attemptsByCell(page)).toEqual({...stored,[CELL]:stored[CELL]!+1});
 });
}
