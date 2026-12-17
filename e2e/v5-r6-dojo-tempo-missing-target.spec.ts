import {test,expect} from '@playwright/test';
import type {DojoStore} from '../src/domain/chordDojo/store';

for(const mode of ['midi','no-midi'] as const)test('an unfinished older tempo review of a deleted saved progression cannot start or write a fake attempt ('+mode+')',async({page})=>{
 const recordKey='loop-vault:chord-dojo-txt-jazz-v1:data';
 const key='vault:removed-after-last-session:ecfa9130';
 await page.addInitScript(({recordKey,key})=>{
  const now=new Date(),today=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  const earlier=new Date(now.getTime()-2*86400000).toISOString();
  const f:DojoStore={app:'loopvault-chord-dojo',fileVersion:4,version:1,revision:1,startedAt:earlier,
   knownQualities:{},shapes:{},voicings:{},settings:{reviewDays:[14,30],progBpm:80,settleMs:60,hintSec:5,degrees:false},
   progressions:{[key]:{state:'provisional',keys:{},recent:[],provisionalAt:earlier,nextCheckAt:earlier}},
   today:{date:today,tasks:[{kind:'progression',key,review:true,roots:[0],seconds:120}],
    cursor:{taskIndex:0,stage:'tempo',keyIndex:0,chordIndex:0,answerSeen:false,hints:[],tempoResults:[]},
    finished:false,added:[],matched:0,startedAt:earlier}};
  localStorage.setItem(recordKey,JSON.stringify(f));
 },{recordKey,key});
 await page.goto('/?p12='+mode+'&p104=none');
 await page.locator('[data-nav="chord-dojo"]').click();
 await expect(page.getByTestId('dojo-home')).toBeVisible();
 if(mode==='midi')await page.evaluate(async()=>(window as typeof window&{__p12Midi:{connect:()=>Promise<void>}}).__p12Midi.connect());
 await page.getByTestId('practice-start').click();
 const stage=page.locator('[data-dojo-screen=practice]');
 await expect(stage.getByText('以前の目標音を復元できません。',{exact:false})).toBeVisible();
 await expect(stage.locator('.dojo-chord-cards>button')).toHaveCount(0);
 await expect(stage).toHaveAttribute('data-dojo-midi-mode',mode==='midi'?'midi':'self');
 const start=stage.getByRole('button',{name:'テンポで始める（Space）',exact:true});
 const preview=stage.getByRole('button',{name:'お手本を聴く（L）',exact:true});
 if(mode==='midi'){
  await expect(start).toBeDisabled();
  await expect(preview).toHaveCount(0); // Connected Tempo intentionally omits the ordinary preview action.
 }else{
  await expect(start).toHaveCount(0);
  await expect(preview).toBeDisabled(); // The manual preview action exists, but has no real notes.
  await expect(stage.getByRole('button',{name:'答えを見る（Space）',exact:true})).toBeDisabled();
 }
 await expect(stage.getByRole('button',{name:'新しいテーマを組み直す'})).toBeEnabled();
 const snapshot=await page.evaluate(k=>localStorage.getItem(k),recordKey);
 await page.locator('body').evaluate(e=>{e.tabIndex=-1;e.focus({preventScroll:true});});
 await page.keyboard.press('Space');await page.keyboard.press('l');
 await expect(stage.getByText(/テンポの練習を開始できません|合いました/)).toHaveCount(0);
 await expect(stage.getByRole('button',{name:'止める（Space）'})).toHaveCount(0);
 expect(await page.evaluate(k=>localStorage.getItem(k),recordKey)).toBe(snapshot);
});
