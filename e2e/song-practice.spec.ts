import { expect, test, type Page } from "@playwright/test";
import { writeMidi, type MidiEvent } from "midi-file";

// Synthetic SMF made for this test only. Go through the ordinary file input,
// normal assignment editor and shared Live MIDI service, not a practice hook.
const lines=[
  {time:[0,.5,1,2,2.5,3,4,4.5,5,6,6.5,7,8],pitch:[64,67,72,74,76,74,72,71,69,64,67,69,65]},
  {time:[0,1,1.5,2,3,3.5,4,5,5.5,6,7,7.5,8],pitch:[48,55,60,55,60,55,45,52,57,52,57,52,53]},
];
function phrase() {
  const tracks=lines.map(({time,pitch},channel)=>{
    const events:MidiEvent[]=[{type:"setTempo",meta:true,deltaTime:0,microsecondsPerBeat:500000}];
    let tick=0;
    for(const [i,beat] of [...time,9,10,11,12].entries()){
      const at=(32+beat)*480,noteNumber=pitch[i]??pitch[i-11];
      events.push({type:"noteOn",channel,noteNumber,deltaTime:at-tick,velocity:90});
      const duration=(time[i+1]-time[i]===1?420:210);
      events.push({type:"noteOff",channel,noteNumber,deltaTime:duration,velocity:0});
      tick=at+duration;
    }
    events.push({type:"endOfTrack",meta:true,deltaTime:0});
    return events;
  });
  return {name:"夜の小径.mid",mimeType:"audio/midi",buffer:Buffer.from(writeMidi({header:{format:1,numTracks:2,ticksPerBeat:480},tracks}))};
}

type Sim = {connect():Promise<void>;disconnect():Promise<void>;emit(ns:number[],on:boolean):void;pedal(on:boolean):void;stats:{opens:number;closes:number}};
const stage=".hd-song.stage";
const range=".songStrip .range";
const shotDir=process.env.GATE1_CAPTURE;
const errors=new WeakMap<Page,string[]>();
const dropTest="Song Practice accepts one MIDI drop from the welcome screen, the song list or practice";
const realTime="wall-clock cold start passes from the model to the first right-hand note";
test.beforeEach(async({page},info)=>{
  page.setDefaultTimeout(5500);
  errors.set(page,[]);
  page.on("pageerror",e=>errors.get(page)!.push(e.message));
  page.on("console",msg=>{if(msg.type()==="error") console.log("browser:",msg.text().slice(0,150));});
  await page.setViewportSize({width:1440,height:900});
  if(info.title!==realTime)await page.clock.install({time:new Date("2026-01-15T00:00:00Z")});
  await page.goto("/?p12=midi");
  await page.locator('[data-nav="song-practice"]').click();
  await expect(page.locator(".songWelcome .drop")).toBeEnabled();
  await page.evaluate(()=> (window as unknown as {__p12Midi:Sim}).__p12Midi.connect());
  await expect(page.locator(".lv-midi-chip")).toHaveAttribute("data-midi-kind","connected");
  if(info.title===dropTest)return;
  await page.locator(".hd-song input[type=file]").setInputFiles(phrase());
  await page.getByRole("button",{name:"この割り当てで開く"}).click();
  // v5.1: a new song joins the list (未着手) and opens from there.
  await expect(page.locator(".shelfRow")).toHaveCount(1);
  await page.locator(".shelfDetail .primary").click();
  await expect(page.locator(range)).toContainText("9 – 10");
  await expect(page.locator(stage)).toHaveAttribute("data-step","listen");
  await page.evaluate(()=>document.fonts.ready);
  if(info.title!==realTime)await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1100)));
});
test.afterEach(async({page},info)=>{
  if(info.status!=="passed") console.log("failed state",await page.locator("body").innerText().then(t=>t.slice(-480)).catch(()=>"closed"));
  expect(errors.get(page)).toEqual([]);
});

async function shot(page:Page,id:string){
  if(shotDir)await page.screenshot({path:shotDir+"/"+id+".png",animations:"disabled"});
}
async function step(p:Page,ms:number) {
  if(ms>0) await p.clock.fastForward(Math.ceil(ms));
}
async function waitForStart(p:Page,run:"intro"|"practice") {
  // Audio preparation and passage changes can finish after the virtual
  // animation frame has parked. Keep rendering until the new run is visible.
  await expect.poll(async()=>{
    await step(p,16);
    return p.locator(stage).getAttribute("data-run");
  },{intervals:[10,20,40]}).toBe(run);
}
async function tap(p:Page,ns:number[]) {
  await p.evaluate(notes=>{
    const input=(window as unknown as {__p12Midi:Sim}).__p12Midi;
    input.emit(notes,true);input.emit(notes,false);
  },ns);
}
const at=(p:Page)=>p.locator(stage).evaluate(e=>Number((e as HTMLElement).dataset.beat));
const tick=60000/72;
async function hitAt(p:Page,beat:number,ns:number[]){
  const gap=(beat-await at(p))*tick;
  if(gap>0) await step(p,gap+1);
  await tap(p,ns);
}
async function play(p:Page,hand:"r"|"l"|"b",omit=-1) {
  const events=new Map<number,number[]>();
  for (const line of hand==="b"?lines:[lines[hand==="r"?0:1]]) {
    line.time.forEach((t,i)=>{
      if(t!==omit)events.set(t,[...events.get(t)??[],line.pitch[i]]);
    });
  }
  for(const [t,ns] of [...events].sort((a,b)=>a[0]-b[0]))await hitAt(p,32+t,ns);
  await step(p,(40.72-await at(p))*tick+25);
}
async function click(p:Page,sel:string) {
  await p.locator(sel).dispatchEvent("click");
  await step(p,22);
}
async function reload(p:Page){
  await p.reload();
  await click(p,'[data-nav="song-practice"]');
  // The menu opens the list with the last song chosen; 続きから弾く restores its record.
  // A song opened but never practised (only listened to) is still 練習を始める; both open its saved passage.
  await expect(p.locator(".shelfDetail .primary")).toHaveText(/続きから弾く|練習を始める|もう一度弾く/);
  await expect(p.locator(".shelfDetail .primary")).toBeEnabled();
  await click(p,".shelfDetail .primary");
  await expect(p.locator(stage)).toBeVisible();
  await p.evaluate(()=>(window as unknown as {__p12Midi:Sim}).__p12Midi.connect());
}
async function frame(p:Page,width:number,height:number,screen:string){
  await p.setViewportSize({width,height});
  await step(p,55);
  await step(p,50);
  if(screen==="guide") {
    const strike=p.locator(".roll .strike");
    await expect(strike).toHaveCSS("z-index","-1");
    await expect(p.locator(".roll .fall.r span").first()).toHaveText("E");
    await expect(p.locator(".roll .fall.r span").first()).toBeVisible();
  }
  const metrics=await p.evaluate(()=>{
    const z=(s:string)=>document.querySelector(s)!;
    const rect=(s:string)=>z(s).getBoundingClientRect();
    const nav=z(".lv-top-nav");
    const outside=[...document.querySelectorAll(".hd-song button, .lv-top-nav button")].filter(b=>{
      const box=b.getBoundingClientRect();
      if(!box.width||getComputedStyle(b).visibility==="hidden"||b.closest('[aria-hidden="true"]'))return false;
      return box.left<-.51||box.right>window.innerWidth+.51||box.bottom>window.innerHeight+.51||box.top<-.51;
    }).map(b=>b.getAttribute("aria-label")||b.textContent?.trim());
    const badLabels=[...document.querySelectorAll(".fall span")].filter(el=>{
      const box=el.getBoundingClientRect(), parent=el.parentElement!;
      return box.width>parent.clientWidth+.51 || box.height>parent.clientHeight+.51;
    }).map(el=>el.textContent);
    const blocked=[...nav.querySelectorAll("button")].filter(b=>{
      const r=b.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.width<30 || (!document.querySelector("[role=dialog]")&&!b.contains(hit));
    }).map(b=>b.getAttribute("data-nav"));
    const actions=document.querySelector("[data-global-actions]")!;
    const lastAction=rect(".songStrip .audio");
    const header=actions.getBoundingClientRect();
    const collision=lastAction.top<header.bottom && lastAction.right>header.left+.5;
    return {outside,badLabels,blocked,collision,navOverflow:nav.scrollWidth-nav.clientWidth,stripOverflow:z(".practiceStrip").scrollWidth-z(".practiceStrip").clientWidth,
      footer:Math.round(rect(".hd-song footer").bottom),roll:Math.round(rect(".roll").height)};
  });
  console.log(screen,width,JSON.stringify(metrics));
  if(shotDir) {
    const original=await p.evaluate(()=>document.documentElement.dataset.appSkin);
    for(const skin of ["moss","mono","rose","paper"]){
      await p.evaluate(x=>{document.documentElement.dataset.appSkin=x;},skin);
      await shot(p,screen+"-"+width+"-"+skin);
    }
    await p.evaluate(x=>{
      if(x) document.documentElement.dataset.appSkin=x;
      else delete document.documentElement.dataset.appSkin;
    },original);
  }
  expect.soft(metrics.outside).toEqual([]);
  expect.soft(metrics.badLabels).toEqual([]);
  expect.soft(metrics.blocked).toEqual([]);
  expect.soft(metrics.collision).toBe(false);
  expect.soft(metrics.navOverflow).toBeLessThanOrEqual(1);
  expect.soft(metrics.stripOverflow).toBeLessThanOrEqual(1);
  expect.soft(metrics.footer).toBeLessThanOrEqual(height);
}
const sizes=[[1440,900],[1280,800],[768,640]];
test("one start through two hands and a 24/24 paper result, then connect to the next passage",async({page:p})=>{
  test.setTimeout(75000);
  await shot(p,"preview");
  await p.locator(".transport .start").click();
  await waitForStart(p,"intro");
  await step(p,7350);
  await expect(p.locator(stage)).toHaveAttribute("data-waiting","true");
  await tap(p,[63]); await step(p,4500);
  expect(await at(p)).toBe(32);
  await shot(p,"right");
  for (const hand of ["r","l"] as const) {
    await expect(p.locator(stage)).toHaveAttribute("data-step",hand+"-learn");
    await play(p,hand);
    await expect(p.locator(stage)).toHaveAttribute("data-step",hand+"-beat");
    await play(p,hand);await play(p,hand);
  }
  await expect(p.locator(stage)).toHaveAttribute("data-step","b-beat");
  await shot(p,"both");
  await play(p,"b");await play(p,"b");
  await expect(p.locator(stage)).toHaveAttribute("data-step","less");
  await expect(p.locator(".keys .target")).toHaveCount(0);
  await shot(p,"less");
  await play(p,"b");
  await expect(p.locator(stage)).toHaveAttribute("data-step","score");
  await step(p,3350);
  await expect(p.locator(".pianoPlane")).toBeHidden();
  await expect(p.locator(".paperStage .travelling")).toHaveCount(0);
  await expect(p.locator(".paperStage .engraved").first()).toBeVisible();
  await shot(p,"sheet");
  await play(p,"b");
  await expect(p.locator(".results b")).toHaveText(["24 / 24","24 / 24"]);
  await expect(p.locator(".routeStep[data-done=true]")).toHaveCount(5);
  // Bars 9-10 are one of the song's two units: the passage is credited, the song is not yet 習得済み.
  await expect(p.locator(".earned")).toContainText("この区間をクリアしました");
  for(const [w,h] of sizes) await frame(p,w,h,"result");
  await click(p,".lessonLinks button:last-child");
  await expect(p.locator(range)).toContainText("9 – 12");
  await expect(p.locator(stage)).toHaveAttribute("data-step","b-beat");
  await waitForStart(p,"practice");
  // Back to the list mid-lap: the lap is neither a clear nor a failure, and judging stops at once.
  await click(p,".songStrip .song");
  await expect(p.locator(stage)).toHaveCount(0);
  await expect(p.locator(".shelfRow .state")).toContainText("1 / 2 区間");
  await expect(p.locator(".shelfRow")).toBeFocused();
  await expect(p.locator(".shelfDetail .sect")).toContainText("1 / 2 区間クリア");
});
test("resume a repeated miss, repair, silence, skip, manual isolation and browser restart",async({page:p})=>{
  await click(p,'[data-part="r"]');
  await click(p,".transport .start");
  await expect(p.locator(stage)).toHaveAttribute("data-run","practice");
  await click(p,".skipStep");
  await play(p,"r",4);
  await expect(p.locator(stage)).toHaveAttribute("data-series","1");
  await reload(p);
  await expect(p.locator(stage)).toHaveAttribute("data-step","r-beat");
  await click(p,".transport .start");
  await play(p,"r",4);
  await expect(p.locator(".turn")).toHaveText("部分練習");
  await shot(p,"repair");
  await hitAt(p,35,[74]);await hitAt(p,36,[72]);await hitAt(p,36.5,[71]);
  await step(p,630);
  await expect(p.locator(".turn")).toHaveText("右手で拍に合わせる");
  await step(p,11000);
  await expect(p.locator(".actionText")).toContainText("入力がありません");
  await click(p,".transport .start");
  await expect(p.locator(stage)).toHaveAttribute("data-run","practice");
  await click(p,".skipStep");
  await expect(p.locator('[data-part="r"]')).toHaveAttribute("data-done","false");
  await click(p,'.hd-song button[data-value="manual"]');
  await expect(p.locator(".manualControls")).toBeVisible();
  await click(p,'.hd-song button[data-value="l"]');
  await click(p,'.hd-song button[data-value="recall"]');
  await reload(p);
  await expect(p.locator('.hd-song button[data-value="l"]')).toHaveAttribute("aria-checked","true");
  await click(p,'.hd-song button[data-value="guide"]');
  await expect(p.locator(stage)).toHaveAttribute("data-step","l-learn");
});
test("input ownership, pause/view/seek, cancellation, failed imports, switch routes",async({page:p})=>{
  await click(p,".transport .listen");
  await expect(p.locator(stage)).toHaveAttribute("data-run","listen");
  await step(p,7400);
  await expect(p.locator(".routeStep[data-done=true]")).toHaveCount(0);
  await click(p,'[data-part="r"]');
  await click(p,".transport .start");
  await p.locator("#main-content").focus();
  await p.keyboard.press("d"); await step(p,450);
  await p.keyboard.press("g"); await step(p,450);await p.keyboard.press("k");
  await expect(p.locator(stage)).toHaveAttribute("data-gate","3");
  await p.keyboard.press("Space");const beat=await at(p);
  await p.keyboard.press("p");await step(p,550);
  await expect(p.locator(".folio")).toBeVisible();
  expect(await at(p)).toBe(beat);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Space");
  await p.evaluate(()=>(window as unknown as {__p12Midi:Sim}).__p12Midi.disconnect());
  await expect(p.locator(stage)).toHaveAttribute("data-run","idle");
  await p.keyboard.press("ArrowRight");
  expect(await at(p)).toBe(33);
  await p.keyboard.press("Escape");
  const file=p.locator(".hd-song input[type=file]");
  await file.setInputFiles([]);
  await file.setInputFiles([phrase(),phrase()]);
  await expect(p.locator(".hd-song [role=alert]")).toContainText("1曲");
  await p.keyboard.press("Escape");
  await file.setInputFiles({...phrase(),buffer:Buffer.from([1,2,3])});
  await expect(p.locator(".hd-song [role=alert]")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator(stage)).toHaveAttribute("data-step","r-learn");
  await click(p,'[data-nav="chord-dojo"]');
  await expect(p.locator(stage)).toHaveCount(0);
  await click(p,'[data-nav="live-midi"]');
  await expect(p.getByTestId("live-midi-web-preview")).toBeVisible();
  await p.keyboard.press("Escape");
  await click(p,'[data-nav="song-practice"]');
  // The menu opens the list; the song's record comes back through 続きから弾く.
  await expect(p.locator(".songShelf")).toBeVisible();
  await expect(p.locator(".shelfDetail .primary")).toBeEnabled();
  await click(p,".shelfDetail .primary");
  await expect(p.locator(stage)).toHaveAttribute("data-step","r-learn");
});
test("three desktop sizes, four skins, focus, reduced motion",async({page:p})=>{
  for(const [w,h] of sizes) {
    await frame(p,w,h,"guide");
    await click(p,'.hd-song button[data-value="manual"]');
    await expect(p.locator(".manualControls")).toBeVisible();
    await frame(p,w,h,"manual");
    await click(p,'.hd-song button[data-value="guide"]');
    await expect(p.locator(".practiceRoute")).toBeVisible();
    await click(p,".folioToggle");await step(p,510);
    await frame(p,w,h,"paper");
    await click(p,".folioToggle");
  }
  await p.emulateMedia({reducedMotion:"reduce"});
  await click(p,".folioToggle");await step(p,300);
  await click(p,".sampleGrades");
  await expect(p.locator(stage)).toHaveAttribute("data-run","sample");
  await step(p,4700);
  for (const skin of ["moss","mono","rose","paper"]){
    await p.evaluate(x=>{document.documentElement.dataset.appSkin=x;},skin);
    // The whole range group is disabled while the demo is playing.
    await expect(p.locator(range)).toBeDisabled();
    await p.locator(".songStrip .song").focus();
    await p.keyboard.press("Tab");
    await expect(p.locator(".folioToggle")).toBeFocused();
    expect(await p.locator(".folioToggle").evaluate(node=>
      node.matches(":focus-visible")&&parseInt(getComputedStyle(node).outlineWidth)>=2
    )).toBe(true);
    await expect(p.locator(".paperStage [data-grade=ok]").first()).toBeVisible();
    await shot(p,"theme-"+skin);
  }
  await expect(p.locator(".routeStep[data-done=true]")).toHaveCount(0);
});

test("next starts at 11, then the last section has no forward or join action",async({page:p})=>{
  await click(p,'.hd-song button[data-value="manual"]');
  await expect(p.locator(".manualControls")).toBeVisible();
  await click(p,".transport .start");
  await expect(p.locator(stage)).toHaveAttribute("data-run","practice");
  await play(p,"r");
  await expect(p.locator(".results b")).toHaveText(["12 / 12","採点なし"]);
  await click(p,".lessonLinks button:first-child");
  await expect(p.locator(range)).toContainText("11 – 12");
  await waitForStart(p,"intro");
  await expect(p.locator(range)).not.toContainText("着地");
  await step(p,6800);
  await expect(p.locator(stage)).toHaveAttribute("data-step","r-learn");
  await click(p,'.hd-song button[data-value="manual"]');
  await expect(p.locator(".manualControls")).toBeVisible();
  await click(p,".transport .start");
  for(let i=0;i<5;i++) await hitAt(p,40+i,[lines[0].pitch[i?i+1:12]]);
  await step(p,3350);
  await expect(p.locator(".results b")).toHaveText(["5 / 5","採点なし"]);
  await expect(p.locator(".lessonLinks")).toHaveCount(0);
  await shot(p,"last");
});
test("P preserves playing, waiting, a change of system and a rest; scrubbing is ungraded",async({page:p})=>{
  await click(p,range);
  await p.getByLabel("終了小節").fill("12");
  await click(p,".songOverlay .apply");
  await expect(p.locator(range)).toContainText("9 – 12");
  await click(p,".transport .listen");
  await expect(p.locator(stage)).toHaveAttribute("data-run","listen");
  const main=p.locator("#main-content");
  await main.focus();
  await step(p,6400);
  const before=await at(p);
  await p.keyboard.press("p");
  await expect(p.locator(".folio")).toBeVisible();
  expect(await at(p)).toBe(before);
  const current=p.locator(".paperStage .phraseSvg[data-active=true]");
  await expect(current).toHaveAttribute("aria-label","9小節からの練習譜");
  await step(p,600);
  await expect(current).toHaveAttribute("aria-label","11小節からの練習譜");
  await shot(p,"crossing");
  await step(p,4300);
  const rest=await at(p);
  await p.keyboard.press("p");
  expect(await at(p)).toBe(rest);
  await expect(p.locator(".phraseGuide .engraved").first()).toBeVisible();
  await step(p,2500);
  await expect(p.locator(stage)).toHaveAttribute("data-run","idle");
  await click(p,'[data-part="r"]');
  await click(p,".transport .start");
  await expect(p.locator(stage)).toHaveAttribute("data-waiting","true");
  await main.focus();await p.keyboard.press("p");await step(p,900);
  expect(await at(p)).toBe(32);
  await p.keyboard.press("Escape");await tap(p,[64]);await step(p,490);
  await expect(p.locator(stage)).toHaveAttribute("data-gate","1");
  await click(p,".transport .icon");
  await p.locator(".roll").dispatchEvent("wheel",{deltaY:100});
  await step(p,20);
  expect(await at(p)).toBe(32.5);
  await expect(p.locator(".phraseGuide [data-grade]")).toHaveCount(0);
  await expect(p.locator(".routeStep[data-done=true]")).toHaveCount(0);
});
test("one track re-assigned to the left: 6/8 pickup, tempo change, 88-key spread and physical releases",async({page:p})=>{
  const events:MidiEvent[]=[
    {type:"timeSignature",meta:true,deltaTime:0,numerator:6,denominator:8,thirtyseconds:8,metronome:36},
  ];
  for(const channel of [0]){
    for(const [i,noteNumber] of [21,63,108].entries())events.push({type:"noteOn",channel,noteNumber,deltaTime:i?0:120,velocity:90});
    for(const [i,noteNumber] of [21,63,108].entries())events.push({type:"noteOff",channel,noteNumber,deltaTime:i?0:120,velocity:0});
    events.push({type:"setTempo",meta:true,deltaTime:0,microsecondsPerBeat:1000000},
      {type:"noteOn",channel,noteNumber:63,deltaTime:120,velocity:90},
      {type:"noteOff",channel,noteNumber:63,deltaTime:120,velocity:0});
  }
  events.push({type:"endOfTrack",meta:true,deltaTime:0});
  const buffer=Buffer.from(writeMidi({header:{format:0,numTracks:1,ticksPerBeat:480},tracks:[events]}));
  await p.locator(".hd-song input[type=file]").setInputFiles({name:"裏拍.mid",mimeType:"audio/midi",buffer});
  await expect(p.locator(".songOverlay")).toContainText("テンポ変化あり");
  await click(p,".trackLine button.icon");
  await click(p,'.trackLine button[data-value=l]');
  await click(p,".songOverlay .apply");
  await expect(p.locator(".song b")).toHaveText("裏拍");
  await expect(p.locator(".routeStep")).toHaveCount(3);
  await expect(p.locator(".keys .key")).toHaveCount(88);
  await click(p,'[data-part="l"]');
  await click(p,".transport .start");await step(p,300);
  await expect(p.locator(stage)).toHaveAttribute("data-waiting","true");
  await tap(p,[21,108]);
  await expect(p.locator(stage)).toHaveAttribute("data-gate","0");
  await p.evaluate(()=>(window as unknown as {__p12Midi:Sim}).__p12Midi.pedal(true));
  await tap(p,[63]);await step(p,800);
  expect(await at(p)).toBe(1.5);
  await tap(p,[63]);
  await p.evaluate(()=>(window as unknown as {__p12Midi:Sim}).__p12Midi.pedal(false));
  await expect(p.locator(stage)).toHaveAttribute("data-gate","2");
  await step(p,3800);
  await expect(p.locator(stage)).toHaveAttribute("data-step","l-beat");
  await expect(p.locator(".fall.auto")).toHaveCount(0);
});

test(realTime,async({page:p})=>{
  // A fresh browser context, the ordinary click and real RAF/audio clocks.
  // This checks the handoff, not audible output or hardware timing.
  await p.locator(".transport .start").click();
  await expect(p.locator(stage)).toHaveAttribute("data-run","intro",{timeout:10000});
  await expect(p.locator(stage)).toHaveAttribute("data-step","r-learn",{timeout:12000});
  await expect(p.locator(stage)).toHaveAttribute("data-waiting","true");
  expect(await at(p)).toBe(32);
});

test("returns to the active song after Home even with an empty Deck", async ({page}) => {
  await page.setViewportSize({width:768,height:640});
  const tempo = page.locator(".practiceStrip .speed .bpm");
  const songBpm = await tempo.textContent();
  await expect(page.locator(".lv-global-bpm-label").first()).toHaveText("BPM");
  await page.getByTestId("global-bpm-up").click();
  await expect(tempo).toHaveText(songBpm!);
  await page.locator('[data-nav="home"]').click();
  // Home no longer has a Song Practice 「続ける」 row: the way back is the menu, its song list, then the song.
  await expect(page.getByRole("button", {name:/Song Practice.*続ける/})).toHaveCount(0);
  await click(page,'[data-nav="song-practice"]');
  await expect(page.locator(".songShelf")).toBeVisible();
  await expect(page.locator(".shelfRow")).toContainText("夜の小径");
  await click(page,".shelfDetail .primary");
  await expect(page.locator(range)).toContainText("9 – 10");
  await expect(tempo).toHaveText(songBpm!);
});

test(dropTest,async({page})=>{
  await page.setViewportSize({width:768,height:640});
  await expect(page.locator(".songWelcome")).not.toContainText(/標準\s*MIDI/);
  async function drop(target:string,...names:string[]){
    // A window still leaving does not take a drop.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const transfer=await page.evaluateHandle(({names,bytes})=>{
      const data=new DataTransfer();
      for(const name of names)data.items.add(new File([new Uint8Array(bytes)],name,{type:"audio/midi"}));
      return data;
    },{names,bytes:Array.from(phrase().buffer)});
    try {
      const source=page.locator(target);
      await source.dispatchEvent("dragover",{dataTransfer:transfer});
      await expect(page.locator(".hd-intake[data-sleeve=open]")).toBeVisible();
      await source.dispatchEvent("drop",{dataTransfer:transfer});
      await expect(page.locator(".hd-intake[data-sleeve=open]")).toHaveCount(0);
    } finally { await transfer.dispose(); }
  }
  const submit=page.getByRole("button",{name:"この割り当てで開く"});
  await drop(".songWelcome .drop","夜.MIDI");
  await submit.click();
  // Added from the welcome screen: the song is listed, 未着手, and nothing starts by itself.
  await expect(page.locator(".shelfRow .state")).toHaveText("未着手");
  await drop(".songShelf","a.mid","b.mid");
  await expect(page.locator(".hd-song .toast")).toContainText("1曲");
  // The same content again (another name) selects the listed song instead of adding a second row.
  await drop(".songShelf","夜の写し.mid");
  await expect(page.getByText("「夜」はすでに一覧にあります")).toBeVisible();
  await expect(page.locator(".shelfRow")).toHaveCount(1);
  await page.locator(".shelfDetail .primary").click();
  await expect(page.locator(stage)).toBeVisible();
  await drop(stage,"a.txt");
  await expect(page.locator(".hd-song .toast")).toContainText(".mid");
  await drop(stage,"a.mid");
  await expect(submit).toBeVisible();
  // Cancel returns to the same practice.
  await page.keyboard.press("Escape");
  await expect(page.locator(stage)).toBeVisible();
});

test("the song list: back from practice, 習得済み after a restart, delete and undo",async({page:p})=>{
  await click(p,".songStrip .song");
  await expect(p.locator(".songShelf")).toBeVisible();
  await expect(p.locator(".shelfRow .state")).toHaveText("未着手");
  await expect(p.locator(".shelfFoot")).toHaveText("1 曲");
  // A record kept by the app (both units cleared with this assignment) shows as 習得済み everywhere.
  await p.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>((ok,no)=>{const r=indexedDB.open("harmodeck-song-practice");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
    const tx=db.transaction("songs","readwrite"),songs=tx.objectStore("songs");
    const all=await new Promise<{id:string;assign:string;progress:Record<string,{units:number[];bars:number[];mastered?:boolean}>}[]>(ok=>{const r=songs.getAll();r.onsuccess=()=>ok(r.result);});
    const meta=all[0];const p=meta.progress[meta.assign];
    p.bars=p.units.flatMap(u=>[2*u,2*u+1]);p.mastered=true;
    songs.put(meta,meta.id);
    await new Promise(ok=>{tx.oncomplete=ok;});db.close();
  });
  await reload(p);
  // The header name is the other way back to the list; on the list itself it is plain text.
  await click(p,'button[aria-label$="Song Practice のメニューへ"]');
  await expect(p.locator(".songShelf")).toBeVisible();
  await expect(p.locator('button[aria-label$="Song Practice のメニューへ"]')).toHaveCount(0);
  await expect(p.locator(".shelfRow .state")).toHaveText("習得済み");
  await expect(p.locator(".shelfDetail .detailTop")).toContainText("習得済み");
  await expect(p.locator(".shelfDetail .primary")).toContainText("もう一度弾く");
  await click(p,'.shelfItem .shelfMenuHost button[aria-haspopup="menu"]');
  await step(p,300);
  const menu=p.getByRole("menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem",{name:"曲を削除"}).dispatchEvent("click");
  await step(p,300);
  const confirm=p.getByRole("dialog");
  await expect(confirm).toContainText("夜の小径");
  await expect(confirm).toContainText("習得済みバッジも削除します。元のMIDIファイルは残ります。");
  await confirm.getByRole("button",{name:"キャンセル"}).dispatchEvent("click");
  await step(p,300);
  await expect(p.locator(".shelfRow")).toHaveCount(1);
  await click(p,'.shelfItem .shelfMenuHost button[aria-haspopup="menu"]');
  await step(p,300);
  await p.getByRole("menuitem",{name:"曲を削除"}).dispatchEvent("click");
  await step(p,300);
  await p.getByRole("dialog").getByRole("button",{name:"削除する"}).dispatchEvent("click");
  await step(p,300);
  await expect(p.locator(".songWelcome")).toBeVisible();
  await p.getByRole("button",{name:"元に戻す"}).dispatchEvent("click");
  await step(p,300);
  await expect(p.locator(".shelfRow .state")).toHaveText("習得済み");
  // A confirmed deletion stays deleted after a restart.
  await click(p,'.shelfItem .shelfMenuHost button[aria-haspopup="menu"]');
  await step(p,300);
  await p.getByRole("menuitem",{name:"曲を削除"}).dispatchEvent("click");
  await step(p,300);
  await p.getByRole("dialog").getByRole("button",{name:"削除する"}).dispatchEvent("click");
  await step(p,11000);
  await p.reload();
  await click(p,'[data-nav="song-practice"]');
  await expect(p.locator(".songWelcome")).toBeVisible();
  await click(p,'[data-nav="home"]');
  await expect(p.getByRole("button",{name:/Song Practice.*続ける/})).toHaveCount(0);
});

test("stopped folio browses independently of the passage and follows again on play", async ({page}) => {
  const paper=page.locator(".paperStage");
  await click(page, ".folioToggle");
  await step(page,400);
  const first=()=>paper.locator(".printScore").first().getAttribute("aria-label");
  const start=await first();
  const before=await at(page);
  const passage=await page.locator(range).innerText();
  const prev=paper.getByRole("button",{name:"前の段を見る"});
  const next=paper.getByRole("button",{name:"次の段を見る"});
  await prev.dispatchEvent("click");
  await step(page,250);
  expect(await first()).not.toBe(start);
  expect(await at(page)).toBe(before);
  await next.dispatchEvent("click");
  await step(page,250);
  expect(await first()).toBe(start);
  await prev.dispatchEvent("click");
  await step(page,250);
  await paper.getByRole("button",{name:"演奏位置へ"}).dispatchEvent("click");
  await step(page,250);
  expect(await first()).toBe(start);
  expect(await page.locator(range).innerText()).toEqual(passage);
  await prev.dispatchEvent("click");
  await page.locator("#main-content").focus();
  await page.keyboard.press("Space");
  await step(page,100);
  await expect(prev).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(paper.locator(".pageTurn")).toContainText("自動送り");
  await expect(page.locator(".lv-app-header-title")).toHaveText("Song Practice");
});

test("one finger switch controls both scores, keyboard and falling notes without moving the passage",async({page:p})=>{
  await p.setViewportSize({width:768,height:640});
  await step(p,180);
  const firstRight=".engraved.r[data-at='32'] .scoreFingers";
  const labels=p.locator(".phraseGuide "+firstRight);
  await expect(labels).toHaveText(/^[1-5]$/);
  const number=await labels.textContent() as string;
  await expect(p.locator(".keys [data-note='64'] .keyFinger")).toHaveText(number);
  await expect(p.locator(".fall.r .rollFinger").first()).toHaveText(number);
  const original=await at(p);
  const turn=async(on:boolean)=>{
    await click(p,'.songStrip button[aria-label="練習の設定"]');
    const option=p.getByRole("button",{name:"指番号",exact:true});
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute("aria-pressed",String(!on));
    await option.dispatchEvent("click");
    await p.getByRole("button",{name:"適用する"}).dispatchEvent("click");
    await step(p,450);
  };
  await click(p,".folioToggle");await step(p,500);
  await expect(p.locator(".paperStage "+firstRight)).toHaveText(number);
  await turn(false);
  await expect(p.locator(".scoreFingers,.keyFinger,.rollFinger")).toHaveCount(0);
  expect(await at(p)).toBe(original);
  await click(p,".folioToggle");await step(p,500);
  await expect(p.locator(".keys .key.target").first()).toBeVisible();
  await reload(p);
  await expect(p.locator(".scoreFingers,.keyFinger,.rollFinger")).toHaveCount(0);
  await turn(true);
  await expect(labels).toHaveText(number);
  await expect(p.locator(".keys [data-note='64'] .keyFinger")).toHaveText(number);
  await expect(p.locator(".fall.r .rollFinger").first()).toHaveText(number);
  await expect(p.locator(range)).toContainText("9 – 10");
});

test("switching guided and manual keeps the staff and roll steady on every frame",async({page:p})=>{
  await p.clock.resume();
  for (const [width,height] of sizes) {
    await p.setViewportSize({width,height});
    const result=await p.evaluate(async()=>{
      const frame=()=>new Promise(requestAnimationFrame);
      const svg=document.querySelector<SVGSVGElement>(".phraseGuide .phraseSvg")!;
      const roll=document.querySelector(".roll")!;
      const views=new Set<string>(), tops=new Set<number>();
      await frame();await frame();
      for(const mode of ["manual","guide","manual","guide"]){
        const button=document.querySelector<HTMLButtonElement>('.modeSwitch button[data-value="'+mode+'"]')!;
        tops.add(roll.getBoundingClientRect().top);
        button.click();
        let selected=0,remaining=120;
        while(selected<5 && remaining-->0){
          await frame();
          tops.add(roll.getBoundingClientRect().top);
          if(button.getAttribute("aria-checked")==="true"){
            selected++;
            views.add(mode+":"+svg.getAttribute("viewBox"));
          }
        }
        if(selected!==5) throw Error("Mode switch did not settle: "+mode);
      }
      return {tops:[...tops],views:[...views],connected:svg.isConnected};
    });
    expect(result.connected).toBe(true);
    expect(result.tops).toHaveLength(1);
    expect(result.views).toHaveLength(2);
  }
});
