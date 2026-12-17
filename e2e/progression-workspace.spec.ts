import {expect,test,type Page} from '@playwright/test';
import {assertNoHorizontalOverflow, dragSaveRange} from './helpers/app';
import { stageMicrophone } from './helpers/bass-stage';
import { backToVault, bassPracticeFromVault, practiceFromVault } from "./helpers/practice";
async function open(page:Page,long:boolean|'text'=false){await page.goto(`/?p104=${long==='text'?'text':long?'long':'normal'}`);await page.locator('[data-nav="vault"]').click();const row=page.locator('.lv-vault-row').filter({hasText:'P10.4 合成曲'}).first();await expect(row).toBeVisible();await row.getByRole('button',{name:/開いて編集/}).click();await expect(page.getByTestId('correction-piano-roll')).toBeVisible();}
const cards=(page:Page)=>page.getByTestId('correction-card');
const notes=(page:Page)=>page.locator('.lv-cw-note[data-card="p104-0"]');
test('P10.4 manual notes retain source, minimum two, overwrite reload and shared undo',async({page})=>{
 await open(page);await cards(page).first().click();await page.getByTestId('correction-mode-edit').click();
 const original=await notes(page).count();expect(original).toBe(4);
 await notes(page).first().click();await expect(page.locator('.lv-cw-note[data-card="p104-0"][data-kind="off"]')).toHaveCount(1);
 await page.getByTestId('correction-undo').click();await expect(page.locator('.lv-cw-note[data-card="p104-0"][data-kind="off"]')).toHaveCount(0);
 await notes(page).first().click();await notes(page).nth(1).click();await notes(page).nth(2).click();await expect(page.locator('.lv-toast').filter({hasText:'最後の2音'})).toBeVisible();
 await expect(page.locator('.lv-cw-note[data-card="p104-0"]:not([data-kind="off"])')).toHaveCount(2);
 await page.getByRole('button',{name:'上書き保存',exact:true}).click();await expect(page.getByRole('button',{name:'上書き保存',exact:true})).toBeDisabled();
 await expect(notes(page)).toHaveCount(2);await page.getByRole('combobox',{name:'この曲の進行',exact:true}).selectOption('10400000-0000-4000-8000-000000000002');await page.getByRole('combobox',{name:'この曲の進行',exact:true}).selectOption('10400000-0000-4000-8000-000000000001');await expect(notes(page)).toHaveCount(2);
 await practiceFromVault(page,'Voicing Loop',{blockId:'10400000-0000-4000-8000-000000000001'});await expect(page.getByTestId('voicing-loop-workspace')).toBeVisible();
});
test('P10.4 range loops for its full span, endpoints adjust, version defaults to range and original stays intact',async({page})=>{
 await open(page);await dragSaveRange(page,25,26);
 // V430-FIX1 §2: deciding a range turns ↻ ループ on by itself (the range's words say 「ループもこの範囲」).
 await expect(page.getByTestId('correction-loop')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByTestId('correction-save-range')).toContainText('25〜26小節（2コード）');
 // V430-W5: the end moves a bar at a time with Shift+← on the chosen card.
 await cards(page).first().click();await page.keyboard.press('Shift+ArrowLeft');await expect(page.getByTestId('correction-save-range')).toContainText('25小節（1コード）');
 await page.getByTestId('correction-play-song').click();await expect.poll(()=>page.evaluate(()=>(window as typeof window&{__lvProgressionPlayback?:{count:number}}).__lvProgressionPlayback?.count??0)).toBeGreaterThanOrEqual(2);
 await page.getByTestId('correction-play-song').click();const count=await page.evaluate(()=>(window as typeof window&{__lvProgressionPlayback?:{count:number}}).__lvProgressionPlayback?.count);await page.waitForTimeout(1100);expect(await page.evaluate(()=>(window as typeof window&{__lvProgressionPlayback?:{count:number}}).__lvProgressionPlayback?.count)).toBe(count);
 await page.getByRole('button',{name:'別の版として保存',exact:true}).click();const dialog=page.getByRole('dialog',{name:'別の版として保存',exact:true});await expect(dialog.getByRole('radio').nth(1)).toBeChecked();await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(page.getByRole('combobox',{name:'この曲の進行',exact:true}).locator('option')).toHaveCount(3);await expect(cards(page)).toHaveCount(1);await expect(cards(page).first()).toHaveAttribute('aria-label',/25小節/);
 await page.getByRole('combobox',{name:'この曲の進行',exact:true}).selectOption('10400000-0000-4000-8000-000000000001');await expect(cards(page)).toHaveCount(8);await expect(notes(page)).toHaveCount(4);
 await dragSaveRange(page,25,26);await page.keyboard.press('Escape');await expect(page.getByTestId('correction-range-band')).toHaveCount(0);
});
test('P10.4 candidates, note move/add, split/delete/boundary, save-aware navigation and text keyboard',async({page})=>{
 await open(page);await cards(page).first().click();await page.locator('[data-testid=correction-name-candidates] button:not([data-start])').nth(1).click();await expect(cards(page).first()).toContainText('変更');
 await page.getByRole('combobox',{name:'この曲の進行',exact:true}).selectOption('10400000-0000-4000-8000-000000000002');const guard=page.getByRole('dialog',{name:'変更を保存しますか？'});await expect(guard).toBeVisible();await guard.getByRole('button',{name:/^戻る/}).click();await expect(page.getByRole('combobox',{name:'この曲の進行',exact:true})).toHaveValue('10400000-0000-4000-8000-000000000001');
 await page.getByTestId('correction-undo').click();await page.getByTestId('correction-mode-edit').click();const note=notes(page).first();await note.scrollIntoViewIfNeeded();const box=await note.boundingBox();if(!box)throw new Error('note missing');await page.mouse.move(box.x+12,box.y+2);await page.mouse.down();await page.mouse.move(box.x+12,box.y-4,{steps:3});await page.mouse.up();await expect(page.locator('.lv-cw-note[data-card="p104-0"][data-kind="manual"]')).toHaveCount(1);
 await page.getByTestId('correction-add-note').click();await page.getByRole('group',{name:'足す音を選ぶ'}).getByRole('button').nth(1).click();await expect(page.locator('.lv-cw-note[data-card="p104-0"][data-kind="manual"]')).toHaveCount(2);
 await page.getByTestId('correction-card-actions').getByRole('button',{name:/2つに分割|分ける/}).click();await expect(cards(page)).toHaveCount(9);await page.getByTestId('correction-undo').click();await expect(cards(page)).toHaveCount(8);
 if(await page.getByTestId('progression-memo-add').isVisible())await page.getByTestId('progression-memo-add').click();await page.getByLabel('メモ',{exact:true}).fill('Space N S Del メモ');await page.keyboard.press('Space');await expect(page.getByTestId('correction-play-song')).toHaveText('▶ 再生');
 await page.locator('[data-nav="home"]').click();const leave=page.getByRole('dialog');await expect(leave).toContainText('保存して移る');await leave.getByRole('button',{name:'保存して移る',exact:true}).click();await expect(page.locator('[data-progression-detail-view]')).toHaveCount(0);
 // P26 C9e: the left nav's Vault brings back the progression page that was left.
 await page.locator('[data-nav="vault"]').click();await expect(page.locator('[data-progression-detail-view]')).toBeVisible();await expect(page.getByLabel('メモ',{exact:true})).toHaveValue('Space N S Del メモ ');
});
// P26 C9e: leaving a progression page by the left nav and coming back with the left nav's Vault.
test('C9e: left nav away from a progression page, then left nav Vault, reopens the same page; on the page the left nav Vault goes to the list',async({page})=>{
 await page.goto('/?p104=vault');await page.locator('[data-nav="vault"]').click();
 await page.locator('.lv-folder-row').filter({hasText:'練習用 B'}).click();
 const row=page.locator('.lv-vault-row').filter({hasText:'転調の練習'});await row.locator('.lv-vault-progression').click();await expect(row).toHaveAttribute('data-selected','true');
 await page.getByTestId('vault-preview').getByRole('button',{name:/開いて編集/}).click();
 const detail=page.locator('[data-progression-detail-view]');const main=page.locator('#main-content');
 // 転調の練習 is the fixture's only 8-bar progression that starts on E♭maj7.
 const same=async()=>{await expect(detail).toBeVisible();await expect(cards(page)).toHaveCount(8);await expect(cards(page).first()).toContainText(/E♭maj7/);};
 await same();
 await page.locator('[data-nav="home"]').click();await expect(main).toHaveAttribute('aria-label','ホーム');await expect(detail).toHaveCount(0);
 await page.locator('[data-nav="vault"]').click();await same();
 // On the page the left nav's Vault is the list (as 「‹ Vault」), with the same row chosen.
 await page.locator('[data-nav="vault"]').click();await expect(detail).toHaveCount(0);await expect(page.locator('.lv-vault')).toBeVisible();await expect(row).toHaveAttribute('data-selected','true');
 // Left from the list, the left nav's Vault stays the list.
 await page.locator('[data-nav="home"]').click();await expect(main).toHaveAttribute('aria-label','ホーム');await page.locator('[data-nav="vault"]').click();await expect(page.locator('.lv-vault')).toBeVisible();await expect(detail).toHaveCount(0);
});
test('C9e: 保存しない on leaving a changed progression page by the left nav; the left nav Vault reopens the page as saved',async({page})=>{
 await open(page);await cards(page).first().click();await page.locator('[data-testid=correction-name-candidates] button:not([data-start])').nth(1).click();await expect(cards(page).first()).toContainText('変更');
 await page.locator('[data-nav="home"]').click();const leave=page.getByRole('dialog',{name:'変更を保存しますか？'});await expect(leave).toBeVisible();await leave.getByRole('button',{name:'保存しない',exact:true}).click();
 await expect(page.locator('#main-content')).toHaveAttribute('aria-label','ホーム');
 await page.locator('[data-nav="vault"]').click();await expect(page.locator('[data-progression-detail-view]')).toBeVisible();
 await expect(page.getByRole('combobox',{name:'この曲の進行',exact:true})).toHaveValue('10400000-0000-4000-8000-000000000001');
 await expect(cards(page).first()).not.toContainText('変更');await expect(page.getByRole('button',{name:'上書き保存',exact:true})).toBeDisabled();
});
test('P10.4 long progression and four viewport sizes have no horizontal overflow',async({page})=>{await open(page,true);await page.getByRole('radio',{name:'全体',exact:true}).click();await expect(cards(page)).toHaveCount(70);for(const [width,height] of [[1920,1080],[1440,900],[960,1032],[768,640]]){await page.setViewportSize({width:width!,height:height!});await assertNoHorizontalOverflow(page);await expect(page.getByTestId('correction-piano-roll')).toBeVisible();}await page.getByTestId('correction-go-start').click();await expect(page.getByTestId('correction-position')).toHaveCount(0);});

test('P10.4 edited text split and range version enter Voicing Loop using saved cards',async({page})=>{
 await open(page,'text');await cards(page).first().click();await page.getByTestId('correction-card-actions').getByRole('button',{name:/2つに分割|分ける/}).click();await expect(cards(page)).toHaveCount(6);
 await backToVault(page);await page.getByRole('dialog',{name:'変更を保存しますか？'}).getByRole('button',{name:'保存して移る',exact:true}).click();await practiceFromVault(page,'Voicing Loop','P10.4 合成曲');await expect(page.getByTestId('voicing-loop-workspace')).toBeVisible();
 await page.locator('[data-nav="vault"]').click();await page.locator('.lv-vault-row').filter({hasText:'P10.4 合成曲'}).first().getByRole('button',{name:/開いて編集/}).click();await expect(cards(page)).toHaveCount(6);
 await cards(page).nth(3).click({button:'right'});await page.keyboard.press('Escape');await dragSaveRange(page,3,4);await expect(page.getByTestId('correction-save-range')).toContainText('3〜4小節');await page.getByRole('button',{name:'別の版として保存',exact:true}).click();const dialog=page.getByRole('dialog',{name:'別の版として保存',exact:true});await expect(dialog.getByRole('radio').nth(1)).toBeChecked();await dialog.getByRole('button',{name:'保存',exact:true}).click();await expect(cards(page)).toHaveCount(2);
 const version=await page.getByRole('combobox',{name:'この曲の進行',exact:true}).inputValue();await practiceFromVault(page,'Voicing Loop',{blockId:version});await expect(page.getByTestId('voicing-loop-workspace')).toBeVisible();
});

test('P10.4 saved edited MIDI notes reach Bass Listen/Play and discard uses the saved harmony',async({page})=>{
 await stageMicrophone(page);
 await open(page);await cards(page).first().click();await page.getByTestId('correction-mode-edit').click();await notes(page).first().click();await notes(page).nth(1).click();
 await backToVault(page);await page.getByRole('dialog',{name:'変更を保存しますか？'}).getByRole('button',{name:'保存して移る',exact:true}).click();await bassPracticeFromVault(page,'P10.4 合成曲');
 // P23-63: bassPracticeFromVault opens the 条件 popover; close it before clicking the stage buttons.
 const closeConditions=async()=>{const conditions=page.getByTestId('bassline-conditions');if((await conditions.getAttribute('aria-expanded'))==='true')await conditions.click();};
 await closeConditions();
 const bassline=page.getByTestId('bassline-echo-view');await expect(bassline).toBeVisible();
 const listen=bassline.getByTestId('bassline-listen');await listen.click();
 const played=()=>page.evaluate(()=>(window as typeof window&{__lvBassSavedPlayback?:{mode:string;notes:readonly (readonly number[])[]}}).__lvBassSavedPlayback);
 await expect.poll(async()=>(await played())?.notes[0]).toEqual([64,67]);
 if((await listen.getAttribute('aria-label'))==='止める')await listen.click();
 await expect(bassline.getByTestId('bassline-record')).toBeEnabled();
 await bassline.getByTestId('bassline-record').click();// The synthetic microphone opens before a full bar of count-in.
 await expect.poll(async()=>(await played())?.mode,{timeout:10_000}).toBe('play');expect((await played())?.notes[0]).toEqual([64,67]);
 await bassline.getByTestId('bassline-stop').click();
 await page.locator('[data-nav="vault"]').click();await page.locator('.lv-vault-row').filter({hasText:'P10.4 合成曲'}).first().getByRole('button',{name:/開いて編集/}).click();await cards(page).first().click();await page.locator('[data-testid=correction-name-candidates] button:not([data-start])').nth(1).click();
 await backToVault(page);await page.getByRole('dialog',{name:'変更を保存しますか？'}).getByRole('button',{name:'保存しない',exact:true}).click();await bassPracticeFromVault(page,'P10.4 合成曲');await closeConditions();await expect(bassline).toBeVisible();
 await bassline.getByTestId('bassline-listen').click();await expect.poll(async()=>(await played())?.mode).toBe('listen');expect((await played())?.notes[0]).toEqual([64,67]);
});

// ---- V430-FIX1 §2: a decided range is where ▶ starts and loops -----------------------------------------

test('V430-FIX1 §2: deciding a range turns ↻ ループ on, ▶ starts at its first bar, the end wraps to its head, and a new decision restarts there',async({page})=>{
 test.setTimeout(60_000);
 await open(page);
 const workspace=page.getByTestId('correction-workspace');
 const loop=workspace.getByTestId('correction-loop');
 const play=workspace.getByTestId('correction-play-song');
 await expect(loop).toHaveAttribute('aria-pressed','false');
 await dragSaveRange(page,27,27);
 await expect(page.getByTestId('correction-save-range')).toContainText('27小節（1コード）');
 await expect(loop).toHaveAttribute('aria-pressed','true');
 // Keep every play request so the lap's head can be read (the request keeps `fromBeat`).
 await page.evaluate(()=>{
  const target=window as unknown as {__lvWorkspaceSong?:{fromBeat:number};__lvV430Starts?:number[]};
  const starts:number[]=[];
  target.__lvV430Starts=starts;
  let current=target.__lvWorkspaceSong;
  Object.defineProperty(target,'__lvWorkspaceSong',{configurable:true,get:()=>current,set:(value:{fromBeat:number})=>{starts.push(value.fromBeat);current=value;}});
 });
 await play.click();
 // One bar at 240 BPM: the head is bar 27 (beat 104); the end of the bar brings the song back to it.
 await expect.poll(async()=>page.evaluate(()=>(window as unknown as {__lvV430Starts?:number[]}).__lvV430Starts?.length??0),{timeout:8000}).toBeGreaterThanOrEqual(2);
 const starts=await page.evaluate(()=>(window as unknown as {__lvV430Starts?:number[]}).__lvV430Starts);
 expect(starts!.slice(0,2)).toEqual([104,104]);
 // Deciding another range while the song plays starts it over at the new head (bar 30 = beat 116).
 await cards(page).nth(5).click();
 await page.keyboard.press('Escape');
 await expect(page.getByTestId('correction-range-band')).toHaveCount(0);
 await expect(loop).toHaveAttribute('aria-pressed','true'); // dropping the range leaves the loop on
 await page.keyboard.press('Shift+ArrowRight');
 await expect(page.getByTestId('correction-save-range')).toContainText('30〜31小節');
 await expect.poll(async()=>page.evaluate(()=>(window as unknown as {__lvV430Starts?:number[]}).__lvV430Starts?.includes(116)??false),{timeout:8000}).toBe(true);
 await expect(cards(page).nth(5)).toHaveAttribute('data-playing','');
 await play.click();
});

test('V430-FIX1 §4: the Vault code mode picks the card on a note drag without moving the pitch; 音を編集 moves it',async({page})=>{
 await open(page);
 const workspace=page.getByTestId('correction-workspace');
 await cards(page).nth(3).click();
 await expect(cards(page).nth(3)).toHaveAttribute('aria-pressed','true');
 const note=page.locator('.lv-cw-note[data-card="p104-0"]').first();
 await note.scrollIntoViewIfNeeded();
 const pitch=(await note.getAttribute('data-pitch'))!;
 const dragUp=async()=>{
  const box=(await note.boundingBox())!;
  const x=box.x+box.width/2;
  const y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,y-30,{steps:5});
  await page.mouse.up();
 };
 await dragUp();
 // §4: no pitch move in the code mode, and the note's card is chosen.
 await expect(note).toHaveAttribute('data-pitch',pitch);
 await expect(cards(page).first()).toHaveAttribute('aria-pressed','true');
 await workspace.getByTestId('correction-mode-edit').click();
 const before=(await note.getAttribute('data-pitch'))!;
 await dragUp();
 await expect(note).not.toHaveAttribute('data-pitch',before);
});
