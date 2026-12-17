import {test,expect,type Page} from '@playwright/test';
import type {DojoStore} from '../src/domain/chordDojo/store';

// Do not import runtime app modules; this is a browser behavior test.
type MidiControl={connect:()=>Promise<void>;emit:(notes:number[],on:boolean)=>void;};
const KEY='loop-vault:chord-dojo-txt-jazz-v1:data';
const stats=(page:Page)=>page.locator('.dojo-endless-stats');
const saved=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!) as DojoStore,KEY);
const endlessKey=async(page:Page)=>Number(await page.locator('[data-endless-key]').getAttribute('data-endless-key'));
const emit=(page:Page,notes:readonly number[],on=true)=>page.evaluate(({notes,on})=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.emit(notes,on),{notes:[...notes],on});
const pc=(n:number)=>(n+12)%12;
const circleNotes=(key:number)=>[[0,4,7,11],[9,3,7,10],[2,3,7,10],[7,4,7,10]].map(([degree,...tones])=>{
 const root=pc(key+degree);return [36+root,...tones.map(tone=>60+pc(root+tone))];
});
async function openBuiltinList(page:Page,mode:'midi'|'no-midi'='midi'){
 await page.goto('/?p12='+mode+'&p104=none');
 await page.locator('[data-nav="chord-dojo"]').click();
 await expect(page.getByTestId('dojo-home')).toBeVisible();
 if(mode==='midi')await page.evaluate(async()=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.connect());
 await page.getByRole('button',{name:'定番の進行',exact:true}).click();
 await expect(page.locator('.dojo-builtin-page')).toBeVisible();
}
async function openEndless(page:Page){
 await openBuiltinList(page);
 const random=page.getByTestId('dojo-random-toggle');
 if(await random.getAttribute('aria-pressed')!=='true')await random.click();
 await page.locator('#dojo-builtin-basics').getByRole('button',{name:'循環進行 を練習する',exact:true}).click();
 await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','active');
}
async function playKey(page:Page,key:number){
 const cards=page.locator('.dojo-endless-cards>button');
 for(const [i,notes] of circleNotes(key).entries()){
  await expect(cards.nth(i)).toHaveAttribute('data-state','current');
  await emit(page,notes,true);
  if(i===3)await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','clear');
  else{
   await expect(cards.nth(i)).toHaveAttribute('data-state','done');
   await emit(page,notes,false);
  }
 }
}

test.describe('R6 results use real session data and destinations',()=>{
 const fixedDate=new Date('2026-12-14T02:03:04.000Z');
 const quitLabel='結果を見て終わる（Esc）';
 const nextLabel='次のキー（おまかせ）';
 const againLabel='もう一度（新しい順番）';
 const actions=(page:Page)=>page.locator('.dojo-finish-r6 > .dojo-actions');
 const summary=(page:Page)=>page.locator('.dojo-endless-summary');

 test('the queued key is used once on either side of auto-advance and partial keys do not offer a fake next',async({page})=>{
  await page.clock.setFixedTime(fixedDate);
  test.setTimeout(60_000);
  await openEndless(page);
  const before=await page.evaluate(k=>localStorage.getItem(k),KEY);
  const [first,second,third]=[10,1,2]; // Fixed input clock; the product still builds and shuffles the bag.
  expect(await endlessKey(page)).toBe(first);
  await playKey(page,first);
  // The release gate keeps the first key in clear until this summary is opened.
  await page.getByRole('button',{name:quitLabel}).click();
  await expect(summary(page).getByRole('heading',{name:'このセッションの集計'})).toBeVisible();
  await expect(summary(page).locator('.dojo-finish-amount')).toHaveText('1 / 12');
  await summary(page).getByRole('button',{name:nextLabel}).click();
  expect(await endlessKey(page)).toBe(second);
  await emit(page,circleNotes(first).at(-1)!,false);
  await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','active');
  await expect(stats(page)).toContainText('1巡目 2/12');
  await expect(page.locator('.dojo-endless-history .dojo-endless-chip')).toHaveCount(1);

  // Complete the second key and let the real 600 ms advance pick the third.
  await playKey(page,second);
  await emit(page,circleNotes(second).at(-1)!,false);
  await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','active');
  expect(await endlessKey(page)).toBe(third);
  await expect(stats(page)).toContainText('1巡目 3/12');
  // Opening the result now must restart this untouched key, not step past it.
  await page.getByRole('button',{name:quitLabel}).click();
  await summary(page).getByRole('button',{name:nextLabel}).click();
  expect(await endlessKey(page)).toBe(third);
  await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','active');
  await expect(page.locator('.dojo-endless-history .dojo-endless-chip')).toHaveCount(2);

  // Previewing a card makes the current key partial. Do not offer a mislabeled next action.
  await page.getByRole('button',{name:'お手本を聴く（L）'}).click();
  await expect(page.locator('.dojo-endless-cards>button').first()).toHaveAttribute('data-playing','true');
  await page.getByRole('button',{name:quitLabel}).click();
  await expect(summary(page).getByRole('button',{name:nextLabel})).toHaveCount(0);
  await expect(summary(page).getByRole('button',{name:againLabel})).toBeFocused();
  const nextDate=new Date(fixedDate.getTime()+2*86400000);
  await page.clock.setFixedTime(nextDate);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dojo-endless')).toHaveAttribute('data-endless-phase','active');
  expect(await endlessKey(page)).toBe(8);
  await expect(stats(page)).toContainText('1巡目 1/12');
  await expect(page.locator('.dojo-endless-history .dojo-endless-chip,.dojo-endless-cards>button[data-playing="true"]')).toHaveCount(0);
  expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBe(before);

  await page.getByRole('button',{name:'このキーをとばす'}).click();
  await page.getByRole('button',{name:quitLabel}).click();
  await page.locator('body').evaluate(e=>{e.tabIndex=-1;e.focus({preventScroll:true});});
  await page.keyboard.press('Escape');
  await expect(page.locator('.dojo-builtin-page')).toBeVisible();
  await page.locator('.dojo-builtin-card').filter({has:page.getByRole('heading',{name:'循環進行',exact:true})}).getByRole('button',{name:/ を練習する$/}).click();
  await page.getByRole('button',{name:'このキーをとばす'}).click();
  await page.getByRole('button',{name:quitLabel}).click();
  await summary(page).getByRole('button',{name:'終わる',exact:true}).click();
  await expect(page.getByTestId('dojo-home')).toBeVisible();
  expect(await page.evaluate(k=>localStorage.getItem(k),KEY)).toBe(before);
 });

 for(const {skin,width,height,reduce} of [
  {skin:'moss',width:768,height:640,reduce:false},
  {skin:'moss',width:1440,height:900,reduce:false},
  {skin:'paper',width:768,height:640,reduce:false},
  {skin:'moss',width:480,height:640,reduce:true},
 ] as const)test(`direct B-flat circle self-check keeps details stable: ${skin} ${width}${reduce?' reduced motion':''}`,async({page},info)=>{
  test.setTimeout(60_000);
  await page.setViewportSize({width,height});
  await page.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'});
  await page.addInitScript(value=>localStorage.setItem('loop-vault:app-skin:v1',value),skin);
  await openBuiltinList(page,'no-midi');
  await page.getByTestId('dojo-key-choice-10').check();
  await page.locator('#dojo-builtin-basics').getByRole('button',{name:'循環進行 を練習する'}).click();
  const practice=page.locator('[data-dojo-screen="practice"]');
  const repeat=practice.getByTestId('dojo-repeat');
  if(await repeat.getAttribute('aria-pressed')==='true')await repeat.click();
  async function round(stage:'see'|'recall'){
   for(let i=0;i<4;i++){
    await expect(practice).toHaveAttribute('data-dojo-cursor','0:'+stage+':0:'+i);
    const show=practice.getByRole('button',{name:'答えを見る（Space）'});
    if(await show.isVisible())await show.click();
    await practice.getByRole('button',{name:'弾けた（Y）'}).click();
    await practice.getByRole('button',{name:'次へ（Enter）'}).click();
   }
  }
  await round('see');
  await page.getByRole('dialog',{name:'1 周弾きました'}).getByRole('button',{name:'② 覚えて弾くへ（Enter）'}).press('Enter');
  await round('recall');
  const result=page.getByTestId('dojo-keydone');
  const endOfLap=page.getByTestId('dojo-finish-enter');
  await expect(result.or(endOfLap)).toBeVisible();
  if(await endOfLap.isVisible())await endOfLap.press('Enter');
  await expect(result).toBeVisible();
  await expect(result.getByRole('heading',{name:'覚えた音'})).toBeVisible();
  await expect(result.getByTestId('dojo-finish-chords')).toHaveText('B♭maj7 · Gm7 · Cm7 · F7');
  await expect(result.locator('.dojo-finish-amount')).toHaveText('8 / 8');
  await expect(result.locator('.dojo-result-key-rail > [data-state="self"]')).toHaveAttribute('data-key-root','10');
  const progress=(await saved(page)).progressions['builtin:circle:1']!;
  expect(progress.state).toBe('provisional');
  expect(progress.keys[10]).toMatchObject({self:true});
  expect(progress.keys[10]?.lastSec).toBeUndefined();
  const details=result.locator('details'),detail=details.locator('summary');
  await expect(page.locator('html')).toHaveAttribute('data-app-skin',skin);
  const before=await actions(page).boundingBox();
  expect(before?.y).toBeGreaterThan(0);
  expect(before!.y+before!.height).toBeLessThanOrEqual(height);
  await expect(details).not.toHaveAttribute('open');
  await page.screenshot({path:info.outputPath('details-closed.png'),animations:'disabled'});
  await detail.press('Enter');
  const record=details.getByRole('region');
  await expect(record).toBeVisible();
  const opened=await actions(page).boundingBox();
  expect(opened?.y).toBe(before?.y);
  await expect(record).toContainText('一致 8/8回');
  await page.screenshot({path:info.outputPath('details-open.png'),animations:'disabled'});
  await page.keyboard.press('Tab');
  await expect(record).toBeFocused();
  await record.press('End');
  await expect.poll(()=>record.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  expect((await actions(page).boundingBox())?.y).toBe(before?.y);
  if(reduce)expect(await details.evaluate(el=>getComputedStyle(el,'::details-content').transitionDuration)).toBe('0s');
  await detail.press('Space');
  await expect(details.getByRole('region')).toHaveCount(0);
  const closed=await actions(page).boundingBox();
  expect(closed?.y).toBe(before?.y);
  await expect(detail).toBeFocused();
  await info.attach('action-row-y',{body:JSON.stringify({skin,width,height,reduce,before:before?.y,opened:opened?.y,closed:closed?.y}),contentType:'application/json'});
  await result.getByRole('button',{name:'一覧へ',exact:true}).click();
  await expect(page.locator('.dojo-builtin-page')).toBeVisible();
 });
});
