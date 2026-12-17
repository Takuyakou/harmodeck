import { expect, test, type Page } from '@playwright/test';
import { openMaster, playLap, releaseAll, root, setCell, STORAGE } from './helpers/master251Loop';

const CELL='A:0';
const AT='2026-10-01T00:00:00.000Z';
type Failure='reject-write'|'lose-readback';
interface Probe { armed: boolean; attempted: string[]; accepted: number; refused: number; noRead: boolean; lost: number; }

async function openPaper(page:Page, failure:Failure){
 await page.setViewportSize({width:768,height:640});
 await page.addInitScript(({key,cell,failure})=>{
  localStorage.setItem('loop-vault:app-skin:v1','paper');
  const p:Probe={armed:false,attempted:[],accepted:0,refused:0,noRead:false,lost:0};
  Object.assign(window,{__masterWriteProbe:p});
  const set=Storage.prototype.setItem,get=Storage.prototype.getItem;
  Storage.prototype.getItem=function(name){
   if(this===localStorage&&name===key&&p.noRead){
    p.noRead=false;p.lost+=1;
    throw new DOMException('synthetic readback was lost','UnknownError');
   }
   return get.call(this,name);
  };
  Storage.prototype.setItem=function(name,value){
   if(this!==localStorage||name!==key)return set.call(this,name,value);
   const candidate=JSON.parse(value);
   if(p.armed&&candidate.master251?.cells?.[cell]?.attempts===2){
    p.attempted.push(value);
    if(failure==='reject-write'){
     p.refused+=1;throw new DOMException('synthetic canonical write failed','QuotaExceededError');
    }
    p.noRead=true;
   }
   const result=set.call(this,name,value);
   p.accepted+=1;
   return result;
  };
 },{key:STORAGE,cell:CELL,failure});
 await openMaster(page,{link:'test',prefs:{guide:'chord',bpm:100,routeId:'single',clickOn:false,modelSoundOn:false},
  master:master=>{
   setCell(master,CELL,{status:'passed',learnedAt:AT,attempts:1,successes:1,lastAt:AT,
    recent:[{at:AT,ok:true,recallSec:.45,usedHint:false}]});
   setCell(master,'B:0',{status:'learning',attempts:1,successes:1,lastAt:AT,
    recent:[{at:AT,ok:true,usedHint:true}]});
  }});
 await expect(root(page)).toHaveAttribute('data-midi-kind','connected');
}
const inspect=(page:Page)=>page.evaluate(key=>{
 const p=(window as unknown as {__masterWriteProbe:Probe}).__masterWriteProbe;
 return {...p,raw:localStorage.getItem(key),temp:localStorage.getItem(key.replace(/data$/,'tmp'))};
},STORAGE);
const arm=(page:Page,armed:boolean)=>page.evaluate(flag=>{
 (window as unknown as {__masterWriteProbe:Probe}).__masterWriteProbe.armed=flag;
},armed);

for(const failure of ['reject-write','lose-readback'] as const){
 test(`Paper Master ${failure}: real 3/3, no false receipt, same durable operation on retry`,async({page},info)=>{
  await openPaper(page,failure);
  const view=root(page), matrix=view.getByTestId('master251-matrix-'+CELL);
  const before=await inspect(page);
  await matrix.click();
  await expect(view).toHaveAttribute('data-test-state','ready');
  await expect(page.getByTestId('master251-test-record-status')).toHaveCount(0);
  await view.getByTestId('master251-test-cancel').click();
  await expect(matrix).toBeFocused();
  expect(await inspect(page)).toEqual(before);

  await arm(page,true);
  await matrix.press('Enter');
  await view.getByTestId('master251-test-start').press('Space');
  await expect(view).toHaveAttribute('data-test-state','running');
  const played=await playLap(page);
  expect(played.cell).toBe(CELL);
  await releaseAll(page,played);
  const result=page.getByTestId('master251-test-result');
  const status=page.getByTestId('master251-test-record-status');
  await expect(result).toContainText('3つとも揃いました',{timeout:15000});
  await expect(status).toHaveAttribute('data-save-state','retry');
  await expect(status).not.toContainText('ヒントなしの回として記録');
  const retry=page.getByTestId('master251-test-record-retry');
  await expect(retry).toBeEnabled();
  const first=await inspect(page);
  expect(first.attempted).toHaveLength(1);
  expect(first.temp).toBeNull();
  if(failure==='reject-write'){
   expect(first.refused).toBe(1);
   expect(first.raw).toBe(before.raw);
   expect(first.accepted).toBe(before.accepted);
  }else{
   expect(first.lost).toBe(1);
   expect(first.raw).toBe(first.attempted[0]);
   expect(first.accepted).toBe(before.accepted+1);
  }
  await page.screenshot({path:info.outputPath('master-record-before-retry.png')});
  await arm(page,false);
  await retry.evaluate(el=>el.addEventListener('click',()=> (el as HTMLButtonElement).click(),{once:true}));
  await retry.press('Enter');
  await expect(status).toHaveAttribute('data-save-state','saved');
  await expect(status).toHaveText('ヒントなしの回として記録');
  await expect(retry).toHaveCount(0);
  const final=await inspect(page);
  // Timestamps, policy entries, counters and revision must match the original attempted transaction exactly.
  expect(final.raw).toBe(first.attempted[0]);
  expect(final.accepted).toBe(before.accepted+1);
  const durable=JSON.parse(final.raw!);
  expect(durable.master251.cells[CELL]).toMatchObject({attempts:2,successes:2});
  expect(durable.master251.cells[CELL].recent).toHaveLength(2);
  expect(durable.master251.cells['B:0']).toEqual(JSON.parse(before.raw!).master251.cells['B:0']);
  expect(durable.settings).toEqual(JSON.parse(before.raw!).settings);
  await result.getByRole('button',{name:'マップに戻る',exact:true}).click();
  await expect(matrix).toBeFocused();
  await view.getByTestId('master251-matrix-A:1').press('Enter');
  await expect(view).toHaveAttribute('data-test-state','ready');
  await expect(view).toHaveAttribute('data-cell','A:1');
  await expect(status).toHaveCount(0);
  expect((await inspect(page)).raw).toBe(final.raw);
 });
}
