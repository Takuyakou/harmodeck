import { expect, test, type Page } from '@playwright/test';
import { master251CanonicalFingerings } from '../src/domain/master251/canonicalFingerings';
import { attemptsByCell, emit, openMaster, root, setCell, startTurn, stopTurn, targetForMasterRange, waitDegree } from './helpers/master251Loop';

const CELL='A:0',AT='2026-11-01T12:00:00.000Z';
const target=targetForMasterRange(CELL,'original');
const canon=master251CanonicalFingerings(target);
const answer='[data-studio-guide],[data-guide-hand],[data-finger-label],[data-score-midi],[data-answer-marker],.keys-roll-note';
const modeLabels={keys:'鍵盤あり',chord:'コード名のみ',key:'キー名のみ'};
const active=(page:Page)=>root(page).locator('.p29-chord[data-current="true"]');

for(const guide of ['keys','chord','key'] as const){
 test(`Master one-lap real ii/V/I cursor and ${modeLabels[guide]} guide do not diverge`,async({page})=>{
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(()=>localStorage.setItem('loop-vault:app-skin:v1','paper'));
  await openMaster(page,{link:'test',prefs:{guide,bpm:65,routeId:'single',clickOn:false,modelSoundOn:false}});
  const view=root(page);
  const keyboard=view.getByTestId('master251-test-keyboard').locator('svg').first();
  await view.getByTestId('master251-matrix-'+CELL).click();
  await expect(view).toHaveAttribute('data-guide',guide);
  const before=await attemptsByCell(page);
  await view.getByTestId('master251-test-start').press('Space');
  await expect(view).toHaveAttribute('data-test-state','running');
  for(const i of [0,1,2] as const){
   await waitDegree(page,i);
   await expect(active(page)).toHaveAttribute('data-testid','master251-test-chord-'+i);
   const name=guide==='key'?'？':target.chords[i].symbol;
   await expect(active(page).locator('b')).toHaveText(name);
   if(guide==='keys'){
    const actual=await keyboard.locator('[data-studio-guide]').evaluateAll(nodes=>nodes.map(node=>({
     pitch:Number(node.getAttribute('data-midi-note')),finger:node.querySelector('[data-finger-label]')?.getAttribute('data-finger-label'),
    })).sort((a,b)=>a.pitch-b.pitch));
    const fixed=[...canon[i]!.labels].sort(([a],[b])=>a-b).map(([pitch,finger])=>({pitch,finger:finger.replaceAll('L','左').replaceAll('R','右')}));
    expect(actual).toEqual(fixed);
   }else{
    await expect(view.locator(answer)).toHaveCount(0);
    await expect(keyboard.locator('title')).toHaveCount(0);
    if(guide==='key')for(const chord of target.chords)expect(await view.innerHTML()).not.toContain(chord.symbol);
   }
  }
  const dialog=page.getByRole('dialog',{name:/1回テスト.*結果/});
  await expect(dialog).toContainText('揃いませんでした（記録しません）',{timeout:12000});
  await expect(active(page)).toHaveAttribute('data-testid','master251-test-chord-2');
  if(guide!=='keys')await expect(view.locator(answer)).toHaveCount(0);
  expect(await attemptsByCell(page)).toEqual(before);
 });
}

test('Master Turn announces a partial receipt only after the real eligible write and not while exercising ①',async({page})=>{
 await openMaster(page,{prefs:{guide:'chord',routeId:'single',bpm:100,clickOn:false,modelSoundOn:false},
  master:master=>setCell(master,CELL,{status:'passed',learnedAt:AT,attempts:1,successes:1,lastAt:AT,recent:[{at:AT,usedHint:false,ok:true}]})});
 const before=await attemptsByCell(page);
 await startTurn(page);
 await waitDegree(page,0);
 await emit(page,target.chords[0].notes);
 await expect(page.getByTestId('master251-chord-0')).toHaveAttribute('data-hit','true');
 await emit(page,target.chords[0].notes,false);
 const status=page.getByTestId('master251-status');
 await expect(status).toHaveAttribute('data-lap-save','saved',{timeout:15000});
 await expect(status).toContainText('✓ 揃ったコードだけ記録しました');
 expect(await attemptsByCell(page)).toEqual({...before,[CELL]:before[CELL]!+1});
 await stopTurn(page);
});
