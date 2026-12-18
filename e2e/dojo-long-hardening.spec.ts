import {test,expect,type Page} from '@playwright/test';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import {openDojo,selectDojoCategory,type MidiControl} from './helpers/p12';
const output='p12-generated/dojo-long-hardening';
async function list(page:Page){await openDojo(page,'no-midi&p104=dojo-long');await page.getByRole('button',{name:'自分の進行',exact:true}).click();await expect(page.locator('.dojo-saved-card')).toHaveCount(8);}
const card=(page:Page,bars:number)=>page.locator('.dojo-saved-card').filter({has:page.locator('.dojo-saved-size',{hasText:`全${bars}小節`})});
// v5.1: a row chooses the progression; its range, practice, theme and details are in the one detail on the right.
const detail=(page:Page)=>page.getByTestId('dojo-saved-detail');
async function choose(page:Page,bars:number){await card(page,bars).locator('h2 button').click();await expect(detail(page).locator('h2')).toHaveText(await card(page,bars).locator('h2').innerText());return detail(page);}
for(const [width,height] of [[1168,764],[1280,720],[1920,1080],[1024,768],[768,900],[375,812]])test(`saved progression list and expanded controls are readable ${width}x${height}`,async({page})=>{
 await page.setViewportSize({width,height});await list(page);mkdirSync(output,{recursive:true});
 // v5.1: the list rows carry no number fields (the range fields are the detail's own).
 await expect(page.locator('.dojo-saved-list').getByRole('spinbutton')).toHaveCount(0);
 await expect(page.locator('.dojo-saved-list')).not.toContainText('練習範囲1');
 await expect(card(page,4).locator('h2')).toHaveText('合成進行 4小節');
 await expect(card(page,12).locator('h2')).toHaveText('合成進行 12小節');
 await expect(card(page,12).locator('.dojo-saved-section')).toHaveText('ユーザー名 ambiguous-bass を含む進行');
 const geometry=()=>page.locator('.dojo-saved-list').evaluate(el=>({columns:getComputedStyle(el).gridTemplateColumns,overflow:document.documentElement.scrollWidth>innerWidth,cards:[...el.querySelectorAll('.dojo-saved-card')].map(c=>({width:c.getBoundingClientRect().width,overflow:c.scrollWidth>c.clientWidth})),buttons:[...el.querySelectorAll('button')].map(b=>b.scrollWidth>b.clientWidth)}));
 let measured=await geometry();expect(measured.overflow).toBe(false);expect(measured.cards.every(c=>!c.overflow)).toBe(true);expect(measured.buttons.some(Boolean)).toBe(false);
 await page.screenshot({path:`${output}/${width}-collapsed.png`,fullPage:true});
 const target=await choose(page,63);
 await expect(target.getByLabel('開始小節')).toBeVisible();await expect(card(page,66).getByRole('spinbutton')).toHaveCount(0);
 expect(await target.getByLabel('開始小節').evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(100);
 measured=await geometry();expect(measured.overflow).toBe(false);expect(measured.cards.every(c=>!c.overflow)).toBe(true);expect(measured.buttons.some(Boolean)).toBe(false);
 await page.screenshot({path:`${output}/${width}-expanded.png`,fullPage:true});
 const eight=await choose(page,8);await expect(eight.locator('.dojo-saved-details')).toContainText(/元MIDI\s*28〜35小節/);
 await expect(eight.locator('.dojo-saved-details')).toContainText(/保存した進行\s*全8小節/);
 await page.screenshot({path:`${output}/${width}-details.png`,fullPage:true});
 writeFileSync(`${output}/${width}-geometry.json`,JSON.stringify({width,height,...await geometry()},null,2));
 if(width===1920)expect((await new AxeBuilder({page:page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page']}).include('.dojo-choose-page').analyze()).violations).toEqual([]);
});
test('range validation, single-bar drill, whole length and collapse preserve independent cards',async({page})=>{
 await list(page);const target=await choose(page,66);
 await target.getByLabel('開始小節').fill('67');await expect(target.getByRole('status')).toHaveText('1〜66小節の範囲で指定してください。');
 await expect(target.getByTestId(/^section-practice:/)).toBeDisabled();
 await target.getByLabel('開始小節').fill('3');await target.getByLabel('終了小節').fill('2');await expect(target.getByRole('status')).toContainText('開始小節は終了小節以下');
 await target.getByLabel('開始小節').fill('2');await target.getByRole('button',{name:'2〜2小節を練習する',exact:true}).click();
 await expect(page.locator('.dojo-chord-cards>button')).toHaveCount(1);await expect(page.locator('.dojo-chord-cards')).toContainText('G');
 await page.locator('.dojo-practice-records summary').click();await expect(page.locator('.dojo-record-panel')).toContainText('進行全体の習熟度');
 await page.getByTestId('dojo-back').click();await expect(page.locator('.dojo-saved-card')).toHaveCount(8);
 // The chosen progression is kept on coming back; its detail starts at 全体 again.
 await expect(card(page,66)).toHaveAttribute('aria-current','true');
 await detail(page).getByRole('button',{name:'全体を練習する',exact:true}).click();await expect(page.locator('.dojo-chord-cards>button')).toHaveCount(66);
});
test('theme disables for an active lesson with a reason, not merely because a progression is long',async({page})=>{
 await list(page);await choose(page,63);await expect(detail(page).getByRole('button',{name:'今日のテーマにする'})).toBeEnabled();
 await detail(page).getByRole('button',{name:'今日のテーマにする'}).click();
 await page.getByTestId('practice-start').click();await page.getByTestId('dojo-back').click();
 await page.getByRole('button',{name:'自分の進行',exact:true}).click();
 await choose(page,63);
 await expect(detail(page).getByRole('button',{name:'今日のテーマにする'})).toBeDisabled();
 await expect(detail(page)).toContainText('今日のレッスンを終了すると選べます。');
});

// ---- Slow-machine single advance: moved here from dojo-single-advance (P26 B3). ----

/**
 * One chord played moves the cursor by one card, also on a slow machine: the automatic step to the next card must not run twice for one answer
 * (it used to, when the page was late drawing the next card: the timer of the step ran again with the answer it had already taken).
 * The slowness is made on purpose: the CPU of the page is throttled.
 */
const expected=JSON.parse(readFileSync(fileURLToPath(new URL('../src/domain/chordDojo/builtins.p12-4.expected.json',import.meta.url)),'utf-8')) as Record<string,{key:number;label:string[];notes:number[][];beats:number[]}[]>;
const F=5;
const emit=(page:Page,notes:readonly number[],on=true)=>page.evaluate(({notes,on})=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.emit(notes,on),{notes:[...notes],on});
const cursor=(page:Page)=>page.locator('.dojo').getAttribute('data-dojo-cursor');

// 20× is the slowest page: the more the page is late, the more likely the double step, so it contains the milder rates. A normal-speed one-card step is what every practice e2e asserts.
for(const rate of [20])test(`one chord moves one card (CPU ${rate}× slower)`,async({page})=>{
 test.setTimeout(120000);
 await openDojo(page);
 await page.getByRole('button',{name:'定番の進行',exact:true}).click();
 await selectDojoCategory(page, "jazz-form");
 const card=page.locator('.dojo-builtin-card').filter({has:page.getByRole('heading',{name:'ジャズブルース',exact:true})});
 await card.getByLabel('ジャズブルースのキー').selectOption(String(F));
 await card.getByRole('button', { name: / を練習する$/ }).click();
 await expect(page.locator('[data-dojo-screen=practice]')).toBeVisible();
 await expect(page.locator('.dojo')).toHaveAttribute('data-dojo-cursor',/:see:0:0$/);
 if(rate>1)await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate',{rate});
 const chords=expected['jf-jazz-blues']![F]!.notes;
 for(let i=0;i<5;i+=1){
  await emit(page,chords[i]!);await emit(page,chords[i]!,false);
  await expect(page.locator('.dojo')).toHaveAttribute('data-dojo-cursor',new RegExp(`:see:0:${i+1}$`),{timeout:20000});
  // nothing more happens by itself
  await page.waitForTimeout(1200);
  expect(await cursor(page),`after chord ${i+1}`).toMatch(new RegExp(`:see:0:${i+1}$`));
 }
});