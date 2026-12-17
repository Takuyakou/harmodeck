import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";

test("R6 Home: actual saved records, compact liner and accessible detail controls", async ({page}) => {
  for (const [width, height] of [[1440,900],[768,640]] as const) {
    await page.setViewportSize({width,height});
    await page.goto("/?p104=vault");
    const hero=page.getByTestId("home-feature");
    const liner=page.getByTestId("home-liner");
    await expect(hero).toBeVisible({timeout:30_000});
    await expect(hero.getByRole("heading",{level:1})).not.toBeEmpty();
    await expect(liner.getByRole("button",{name:/棚から選ぶ/}).first()).toBeVisible();
    const record=await hero.locator(".lv-home-loop-record").boundingBox();
    expect(record!.width).toBeGreaterThan(width === 1440 ? 720 : 400);
    await expect(hero.locator(".lv-home-vinyl-brand")).toHaveText("HarmoDeck");
    const chordBand = (await hero.locator(".lv-home-chips").boundingBox())!;
    expect(record!.x).toBeGreaterThanOrEqual(chordBand.x + chordBand.width - 1);
    expect(record!.y).toBeLessThan(chordBand.y);
    expect(await hero.getByTestId("home-feature-play").evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    const main=page.locator("#main-content");
    expect(await main.evaluate(el=>el.scrollTop)).toBe(0);
    const resume = liner.getByRole("button", {name:"続ける"});
    await expect(resume).toBeInViewport({ ratio: 1 });
    const x = (await resume.boundingBox())!;
    expect(x.width).toBeGreaterThan(55);
    await assertNoHorizontalOverflow(page);
    const recent=page.locator(".lv-home-recent-fold > summary");
    await recent.focus();
    await recent.press("Enter");
    await expect(page.getByTestId("home-recent-row").first()).toBeVisible();
    await recent.press("Enter");
    await expect(page.getByTestId("home-recent-row").first()).toBeHidden();
    await liner.getByRole("button",{name:"キーで聴く",exact:true}).click();
    await expect(page.getByTestId("home-drawer-keys")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("home-drawer-keys")).toBeHidden();
    await expect(liner.getByRole("button",{name:"キーで聴く",exact:true})).toBeFocused();
  }
});

test("R6 first record keeps capture, text and synthetic sample actions in the real app", async ({page})=>{
  await page.setViewportSize({width:768,height:640});
  await page.goto("/");
  const guide=page.getByTestId("first-capture-guide");
  await expect(guide.getByRole("heading",{name:"最初の進行を、棚に一枚。"})).toBeVisible({timeout:30_000});
  await expect(guide.getByRole("button",{name:"MIDI から取り込む"})).toBeVisible();
  await guide.getByRole("button",{name:"コード譜のテキストを貼り付け"}).click();
  await expect(page.getByTestId("text-progression-capture")).toBeVisible();
});

test("R6 empty Paper shelf has real built-in samples within the initial view at both sizes", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  for (const [width, height] of [[1440, 900], [768, 640]]) {
    await page.setViewportSize({width, height});
    await page.goto("/");
    const list = page.getByTestId("first-record-sample");
    await expect(list).toHaveCount(3);
    await expect(page.getByText("Your first")).toBeVisible();
    const caption = page.getByTestId("first-capture-guide").getByText("MIDI かコード譜から始められます。", { exact: true });
    await expect(caption).toBeVisible();
    const gap = await caption.evaluate((el) => {
      const disc = document.querySelector(".lv-home-first-record-mark .lv-home-vinyl-disc")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const rx = disc.width / 2, ry = disc.height / 2, cx = disc.left + rx, cy = disc.top + ry;
      return Math.min(...Array.from(range.getClientRects()).map((line) => {
        const y = Math.min(line.bottom, Math.max(line.top, cy));
        const dy = Math.min(1, Math.abs(y - cy) / ry);
        return cx - rx * Math.sqrt(1 - dy * dy) - line.right;
      }));
    });
    expect(gap).toBeGreaterThan(6);
    const required = page.getByTestId("first-capture-guide").getByRole("button").or(list);
    await expect(required).toHaveCount(6);
    const geometry = await required.evaluateAll(nodes => nodes.map(element => {
      const {x, y, width, height} = element.getBoundingClientRect();
      return x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight &&
       element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }));
    expect(geometry).toEqual(Array(6).fill(true));
    await assertNoHorizontalOverflow(page);
    expect(await page.locator("#main-content").evaluate(el => el.scrollTop)).toBe(0);
    await page.getByTestId("first-capture-samples").click();
    const covers = page.locator(".lv-home-sleeve-name");
    await expect(covers).toHaveCount(3);
    expect((await covers.allTextContents()).sort()).toEqual(["丸サ進行", "循環進行", "王道進行"].sort());
    await expect(page.getByRole("button",{name:"棚から選ぶ：サンプル：循環進行"})).toBeVisible();
    // The explicit add uses the actual store. Start fresh on the next size.
    await page.evaluate(() => localStorage.clear());
  }
});

test("R6 native-title preference still exposes real mouse and keyboard search without adding another navigator", async ({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("loop-vault:standard-title-bar:v1",JSON.stringify({version:1,value:true}));
    localStorage.setItem("loop-vault:app-skin:v1","paper");
  });
  await page.setViewportSize({width:768,height:640});
  await page.goto("/?p104=vault");
  const search=page.getByRole("navigation",{name:"メインメニュー"}).getByRole("button",{name:"検索",exact:true});
  await expect(search).toBeVisible({timeout:30_000});
  await expect(page.locator("[data-titlebar]")).toHaveCount(0);
  await expect(page.getByRole("navigation",{name:"メインメニュー"})).toHaveCount(1);
  await search.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await assertNoHorizontalOverflow(page);
});

test("R6 Home shows the three accepted captions, key counts and Master preview without rewriting practice records", async ({ page }) => {
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const cells = Object.fromEntries([0,10,8,6,4,2,1].map(key => [`A:${key}`,{
      form:"A",key,status:"passed",attempts:1,successes:1,learnedAt:at,recent:[],
    }]));
    localStorage.setItem("loop-vault:chord-dojo-txt-jazz-v1:data", JSON.stringify({
      app:"loopvault-chord-dojo", fileVersion:4,version:1,revision:1,startedAt:at,
      master251:{version:1,cells},
      knownQualities:{},shapes:{},voicings:{},progressions:{},
      settings:{reviewDays:[14,30],progBpm:70,settleMs:60,hintSec:5,degrees:false},
    }));
    localStorage.setItem("loop-vault:dojo-recent:v1", JSON.stringify([{
      kind:"master",id:"master251",key:11,at,master:{tab:"grab",form:"A",range:"original",routeId:"single"},
    }]));
  });
  await page.goto("/?p104=vault");
  const liner=page.getByTestId("home-liner");
  for(const label of ["01 / RESUME","02 / SESSIONS","03 / SHELF"]) await expect(liner.getByText(label,{exact:true})).toBeVisible();
  const chart=liner.getByTestId("home-key-distribution");
  await expect(chart.locator('button[data-key-count]')).toHaveCount(12);
  const counts=await chart.locator('button[data-key-count]').evaluateAll(rows=>rows.map(row=>Number(row.getAttribute("data-key-count"))));
  expect(counts[0]).toBeGreaterThan(0);
  expect(counts.some(n=>n===0)).toBe(true);
  expect(counts.reduce((a,b)=>a+b,0)).toBe(7);
  await expect(liner.getByRole("button",{name:"移調",exact:true})).toHaveAttribute("aria-pressed","true");
  await liner.getByRole("button",{name:"キーで聴く",exact:true}).click();
  await expect(chart).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(chart).toBeVisible();
  await expect(liner.getByTestId("home-master-resume-progress")).toHaveText("12 キー中 7 キー");
  const before=await page.evaluate(()=>localStorage.getItem("loop-vault:chord-dojo-txt-jazz-v1:data"));
  const preview=liner.getByRole("button",{name:"2-5-1 Master B のお手本を試聴"});
  await expect(preview).toBeInViewport({ratio:1});
  await preview.click();
  await expect(liner.getByRole("button",{name:"2-5-1 Master のお手本を止める"})).toBeVisible();
  await liner.getByRole("button",{name:"2-5-1 Master のお手本を止める"}).click();
  await expect(preview).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem("loop-vault:chord-dojo-txt-jazz-v1:data"))).toBe(before);
  const boxes=await page.locator("[data-home-loop-chord]").evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().left));
  const cells=await page.locator("[data-roll-chord]").evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().left));
  expect(cells).toHaveLength(boxes.length);
  cells.forEach((x,index)=>expect(Math.abs(x-boxes[index]!)).toBeLessThanOrEqual(1));
});

test("R6 four vinyl palettes and one-line session heading survive both supported sizes", async ({browser})=>{
  const cases=[
    { skin:"moss", wax:"rgb(15, 19, 17)", groove:"rgb(183, 206, 172)", label:"rgb(183, 206, 172)" },
    { skin:"mono", wax:"rgb(17, 16, 18)", groove:"rgb(241, 234, 227)", label:"rgb(241, 234, 227)" },
    { skin:"rose", wax:"rgb(21, 16, 21)", groove:"rgb(232, 186, 203)", label:"rgb(232, 186, 203)" },
    { skin:"paper", wax:"rgb(19, 25, 20)", groove:"rgb(186, 211, 179)", label:"rgb(53, 89, 66)" },
  ];
  for (const c of cases) {
    const context=await browser.newContext({ viewport:{ width:768,height:640 }, reducedMotion:"reduce" });
    try{
      const page=await context.newPage();
      await page.addInitScript(s=>localStorage.setItem("loop-vault:app-skin:v1",s),c.skin);
      await page.goto("/?p104=vault");
      const vinyl=page.locator(".lv-home-loop-record");
      await expect(vinyl).toBeVisible();
      for(const [width,height] of [[768,640],[1440,900]]){
        await page.setViewportSize({width:width!,height:height!});
        await expect(vinyl.locator(".lv-home-vinyl-disc")).toHaveCSS("fill",c.wax);
        await expect(vinyl.locator(".lv-home-vinyl-label")).toHaveCSS("fill",c.label);
        await expect(vinyl.locator(".lv-home-vinyl-groove:not([data-current])").first()).toHaveCSS("stroke",c.groove);
        if(c.skin==="paper") await expect(vinyl.locator(".lv-home-vinyl-print")).toHaveCSS("fill","rgb(244, 239, 229)");
        const header=page.locator(".lv-home-liner .lv-home-practice > .lv-home-head");
        await expect(header.getByText("02 / SESSIONS")).toBeVisible();
        const geometry=await header.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return Array.from(el.children).map(child=>{
            const range=document.createRange();
            range.selectNodeContents(child);
            const text=Array.from(range.getClientRects()).filter(x=>x.width>0 && x.height>2);
            return { rows:new Set(text.map(x=>Math.round(x.top))).size, outside: text.some(p=>p.left<r.left-.5||p.right>r.right+.5) };
          });
        });
        expect(geometry).toEqual([{rows:1,outside:false},{rows:1,outside:false},{rows:1,outside:false}]);
      }
    }finally{await context.close();}
  }
});
