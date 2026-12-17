import { expect, test, type Page } from '@playwright/test';
import { next, openDojo } from './helpers/p12';

const key='loop-vault:chord-dojo-txt-jazz-v1:data';
const repeat='もう一度 ① を弾く（R）';
const continueToRecall='② 覚えて弾くへ（Enter）';
const practice=(page:Page)=>page.locator('[data-dojo-screen="practice"][data-practice-frame="a"]');
const prompt=(page:Page)=>page.getByRole('dialog',{name:'1 周弾きました',exact:true});
const cursor=(page:Page,stage:string,i=0)=>expect(page.locator('.dojo')).toHaveAttribute('data-dojo-cursor',`0:${stage}:0:${i}`);

async function start(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.addInitScript(recordKey=>{
    localStorage.setItem('loop-vault:app-skin:v1','paper');
    const probe={writes:0,starts:0};
    Object.assign(window,{__standardLapProbe:probe});
    const setItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(name,value){
      if(this===localStorage&&name===recordKey)probe.writes+=1;
      return setItem.call(this,name,value);
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args:Parameters<typeof start>){
      probe.starts+=1;
      return start.apply(this,args);
    };
  },key);
  await openDojo(page,'no-midi');
  await expect(page.locator('html')).toHaveAttribute('data-app-skin','paper');
  await page.getByRole('button',{name:'定番の進行',exact:true}).click();
  await page.getByRole('button',{name:'ii–V–I を練習する',exact:true}).click();
  const v=practice(page);
  await expect(v).toHaveAttribute('data-dojo-midi-mode','self');
  await expect(v.getByTestId('dojo-repeat')).toHaveAttribute('aria-pressed','false');
  await expect(v.locator('.dojo-endless-chord')).toHaveText(['Dm7','G7','Cmaj7']);
}

function evidence(page:Page){
  return page.evaluate(recordKey=>{
    const probe=(window as typeof window&{__standardLapProbe:{writes:number;starts:number}}).__standardLapProbe;
    return {...probe,record:localStorage.getItem(recordKey)};
  },key);
}

async function completeLap(page:Page){
  const v=practice(page);
  for(let i=0;i<3;i++){
    await cursor(page,'see',i);
    await expect(prompt(page)).toHaveCount(0);
    await v.getByRole('button',{name:'弾けた（Y）',exact:true}).click();
    await next(page);
  }
}

async function visiblyContained(page:Page){
  const dialog=prompt(page);
  const geometry=await dialog.evaluate(el=>{
    const box=el.getBoundingClientRect();
    const hit=(target:Element)=>{
      const r=target.getBoundingClientRect();
      const hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
      return !!hit&&target.contains(hit)&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    };
    return {
      left:box.left, right:innerWidth-box.right, top:box.top,bottom:innerHeight-box.bottom,width:box.width,
      buttons:[...el.querySelectorAll('button')].map(hit), modal:getComputedStyle(el).backgroundColor,
    };
  });
  expect(geometry.width).toBeGreaterThanOrEqual(470);
  expect(Math.min(geometry.left,geometry.right,geometry.top,geometry.bottom)).toBeGreaterThan(16);
  expect(Math.abs(geometry.left-geometry.right)).toBeLessThan(4);
  expect(Math.abs(geometry.top-geometry.bottom)).toBeLessThan(4);
  expect(geometry.buttons).toEqual([true,true,true,true]);
  expect(geometry.modal).toBe('rgb(244, 239, 229)');
}

for(const [width,height] of [[1440,900],[768,640]]){
  test(`Paper ${width}×${height}: real single-lap prompt; Escape and Continue do not resave or audition`,async({page})=>{
    await start(page,width,height);
    const before=await evidence(page);
    await completeLap(page);
    const dialog=prompt(page);
    await expect(dialog).toBeVisible();
    await cursor(page,'memorize');
    await expect(dialog.getByText('現在の段階をもう一度弾けます。',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:repeat,exact:true})).toHaveCount(1);
    await expect(dialog.getByRole('button',{name:continueToRecall,exact:true})).toBeFocused();
    await visiblyContained(page);
    const completed=await evidence(page);
    expect(completed.writes-before.writes).toBe(3);
    expect(completed.starts).toBe(before.starts);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await cursor(page,'memorize');
    const fallback=practice(page).getByRole('button',{name:continueToRecall,exact:true});
    await expect(fallback).toBeVisible();
    await expect(fallback).toBeFocused();
    expect(await evidence(page)).toEqual(completed);

    await page.keyboard.press('Enter');
    await cursor(page,'recall');
    await expect(dialog).toHaveCount(0);
    expect(await evidence(page)).toEqual(completed);
  });

  test(`Paper ${width}×${height}: results use the real one-lap history and do not resave or audition`,async({page})=>{
    await start(page,width,height);
    await completeLap(page);
    const dialog=prompt(page);
    await expect(dialog).toBeVisible();
    const completed=await evidence(page);
    await dialog.getByRole('button',{name:'結果を見る',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'今日、自分の語彙に増えたもの',exact:true})).toBeVisible();
    await page.getByText('今回の練習の詳しい記録',{exact:true}).click();
    const summary=page.getByTestId('dojo-lesson-summary');
    await expect(summary.locator('[data-task-kind="progression"]')).toHaveAttribute('data-task-outcome','attempted');
    await expect(summary).toContainText('途中まで実施');
    await expect(summary).toContainText('一致 3/3回');
    expect(await evidence(page)).toEqual(completed);
  });
}

test('repeat restarts Stage 1 without a write; continuous repeat bypasses the single-lap modal',async({page})=>{
  await start(page,768,640);
  await completeLap(page);
  const dialog=prompt(page);
  await expect(dialog).toBeVisible();
  const completed=await evidence(page);
  await page.keyboard.press('r');
  await expect(dialog).toHaveCount(0);
  await cursor(page,'see');
  await expect(practice(page).getByTestId('dojo-progress-lap')).toContainText('2周目');
  expect(await evidence(page)).toEqual(completed);
  await practice(page).getByTestId('dojo-repeat').click();
  await completeLap(page);
  await cursor(page,'see');
  await expect(dialog).toHaveCount(0);
  await expect(practice(page).getByTestId('dojo-progress-lap')).toContainText('3周目');
});
