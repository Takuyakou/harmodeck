import {test,expect,type Locator,type Page} from '@playwright/test';
import {dojoCategory,openDojo,selectDojoCategory,type DojoCatalogueCategory} from './helpers/p12';
import {settlePaint} from './helpers/settle';

/**
 * The list of 定番の進行 (the earlier groups, Original, Jazz): the titles of the cards are one colour, and coming back from a practice
 * (the back button or Esc) puts the list at the scroll it had when the button was pressed, with the focus on that button.
 */
async function openList(page:Page){
 await openDojo(page,'midi');
 await page.getByRole('button',{name:'定番の進行',exact:true}).click();
 await expect(page.locator('.dojo-builtin-jump')).toBeVisible();
}
/** The element that scrolls the list: the nearest ancestor with room to scroll. */
const scrollTopOf=(page:Page)=>page.evaluate(()=>{
 const start=document.querySelector('.dojo-builtin-jump')!;
 for(let p=start.parentElement;p;p=p.parentElement){const y=getComputedStyle(p).overflowY;if((y==='auto'||y==='scroll')&&p.scrollHeight>p.clientHeight)return p.scrollTop;}
 return document.scrollingElement!.scrollTop;
});
const centerButton=(button:Locator)=>button.evaluate(element=>element.scrollIntoView({block:'center'}));

test('the titles of the cards are one colour and weight across all separately mounted categories',async({page})=>{
 await openList(page);
 const titles:string[]=[];
 for(const [category,count] of [['basics',6],['jpop',8],['minor',6],['jazz',14],['jazz-form',3],['neosoul',10],['original',2],['jazz-progressions',12]] as const){
  await selectDojoCategory(page,category);
  const shown=page.locator('.dojo-builtin-title > h2,.dojo-builtin-title > h3');
  await expect(shown).toHaveCount(count);
  titles.push(...await shown.evaluateAll(elements=>elements.map(element=>{const s=getComputedStyle(element);return s.color+'|'+s.fontWeight+'|'+s.fontSize;})));
 }
 expect(new Set(titles)).toEqual(new Set([(await page.locator('.dojo-builtin-title > h2,.dojo-builtin-title > h3').first().evaluate(el=>getComputedStyle(el).color))+'|700|13px']));
});

// Enter via the card primary, or enable the shared random-key switch first.
const ENTRANCES:[string,DojoCatalogueCategory,string,boolean][]=[
 ['a standard card','jazz','.dojo-builtin-card [data-focus-key^="practice:"]',false],
 ['a standard card with random key','jazz','.dojo-builtin-card:not([data-long]) [data-focus-key^="practice:"]',true],
 ['an Original card','original','.dojo-original-card [data-focus-key^="original:"]',false],
 ['an Original card with random key','original','.dojo-original-card [data-focus-key^="original:"]',true],
 ['a Jazz Progressions card','jazz-progressions','[data-testid=jazz-open]',false],
 ['a Jazz Progressions card with random key','jazz-progressions','[data-testid=jazz-open]',true],
];
for(const [name,category,selector,random] of ENTRANCES){
 for(const how of ['back button','Esc'] as const){
  test('coming back ('+how+') from '+name+' restores the selected category, scroll and focus',async({page})=>{
   test.setTimeout(60000);
   // Use a single column so the selected category itself scrolls. Original has only two cards.
   await page.setViewportSize({width:560,height:category==='original'?340:520});
   await openList(page);
   await selectDojoCategory(page,category);
   if(random)await page.getByTestId('dojo-random-toggle').click();
   const button=page.locator(selector).last();
   await centerButton(button);
   await button.click({trial:true});
   const before=await scrollTopOf(page);
   const originalBounds=(await button.boundingBox())!;
   expect(before).toBeGreaterThan(0);
   await button.click();
   await expect(page.locator('.dojo-builtin-jump')).toHaveCount(0);
   if(how==='Esc')await page.keyboard.press('Escape');
   else await page.getByRole('button',{name:'定番の進行へ戻る',exact:true}).click();
   await expect(dojoCategory(page,category)).toHaveAttribute('aria-pressed','true');
   await settlePaint(page);
   await expect(button).toBeFocused();
   // A first practice can insert 最近やった before the list. Restore the original
   // offset unless it would hide the link, then scroll just enough to reveal it.
   await expect(button).toBeInViewport({ratio:1});
   const current=await scrollTopOf(page);
   const rect=(await button.boundingBox())!;
   const main=(await page.locator('#main-content').boundingBox())!;
   const unadjustedBottom=rect.y+rect.height+current-before;
   const required=Math.max(0,unadjustedBottom-(main.y+main.height));
   if(required>0){
    await expect(page.getByTestId('dojo-recent-row')).toBeVisible();
    expect(unadjustedBottom).toBeGreaterThan(originalBounds.y+originalBounds.height);
   }
   expect(Math.abs(current-before-required)).toBeLessThanOrEqual(4);
  });
 }
}

test('if resizing makes the old scroll impossible, the same Jazz card is focused and in view',async({page})=>{
 test.setTimeout(60000);
 await page.setViewportSize({width:600,height:480});
 await openList(page);
 await selectDojoCategory(page,'jazz-progressions');
 const button=page.locator('[data-jazz-item=jazz-progressions-011]').getByTestId('jazz-open');
 await centerButton(button);
 await button.click({trial:true});
 const previous=await scrollTopOf(page);
 expect(previous).toBeGreaterThan(0);
 await button.click();
 await expect(page.locator('.dojo-builtin-jump')).toHaveCount(0);
 await page.setViewportSize({width:1440,height:900});
 await page.keyboard.press('Escape');
 await expect(dojoCategory(page,'jazz-progressions')).toHaveAttribute('aria-pressed','true');
 await expect(button).toBeFocused();
 await expect(button).toBeInViewport({ratio:1});
 await expect.poll(()=>scrollTopOf(page)).toBeLessThan(previous);
});
