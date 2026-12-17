import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openDojo, type MidiControl } from "./helpers/p12";
import { installDojoPianoProbe, pianoNotes } from "./helpers/dojoPianoProbe";

type RawEvent={startBeat:number;durationBeats:number;expectedPitches:number[];expectedNames:string[];leftHand:string[];rightHand:string[];
  struck:{pitch:number;offsetBeats:number;durationBeats:number}[]};
type RawProgression={id:string;events:RawEvent[]};
const read=<T,>(name:string) => JSON.parse(readFileSync(new URL(`../src/domain/chordDojo/${name}.json`,import.meta.url),"utf8")) as T;
const rawOriginal=read<{progressions:RawProgression[]}>("originalPractice").progressions[0]!;
const rawJazz=read<{progressions:RawProgression[]}>("jazzProgressions").progressions[0]!;
const jazzGolden=read<{progressions:{id:string;itemTonic:number;cards:{expectedPitches:number[]}[]}[]}>("jazzTranspose.expected").progressions;
const asc=(a:number[])=>[...a].sort((x,y)=>x-y);
const parts=(card:RawEvent,shift=0) => ({
  left:asc(card.leftHand.map(n=>card.expectedPitches[card.expectedNames.indexOf(n)]!+shift)),
  right:asc(card.rightHand.map(n=>card.expectedPitches[card.expectedNames.indexOf(n)]!+shift)),
});
const values=(locator:Locator, attr:string) => locator.evaluateAll((nodes,attr)=>nodes.map(e=>Number(e.getAttribute(attr))).sort((a,b)=>a-b),attr);
const roll=(card:Locator)=>card.getByTestId("keys-mini-roll");
const geometry=(stage:Locator)=>stage.evaluate(root=>{
  const pane=document.querySelector("#main-content")!.getBoundingClientRect();
  const keyboard=root.querySelector(".dojo-keyboard")!.getBoundingClientRect();
  const staff=root.querySelector(".dojo-grand-staff");
  return {inside:keyboard.top>=pane.top-1&&keyboard.bottom<=pane.bottom+1&&keyboard.left>=pane.left-1&&keyboard.right<=pane.right+1,
    viewbox:staff?.getAttribute("viewBox"), count:root.querySelectorAll(".dojo-keyboard [data-midi-note]").length};
});
const records=(page:Page,kind:string)=>page.evaluate(kind=>localStorage.getItem(`loop-vault:${kind==="jazz"?"jazz-progressions":"original-practice"}-v1:data`),kind);

for(const skin of ["moss","paper"]) for(const width of [768,1440]) for(const kind of ["jazz","original"] as const){
 test(`${kind} ${skin} ${width}: isolated guides and authored timing rolls`,async({page},info)=>{
  await page.setViewportSize({width,height:width===768?640:900});
  await page.addInitScript(skin=>localStorage.setItem("loop-vault:app-skin:v1",skin),skin);
  await openDojo(page,"midi");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.getByTestId(kind === "jazz" ? "dojo-catalogue-category-jazz-progressions" : "dojo-catalogue-category-original").click();
  await page.locator(".dojo-builtin-page .dojo-card-primary").first().click();
  const stage=page.getByTestId(`dojo-${kind}`);
  await expect(stage).toBeVisible();
  await page.screenshot({path:info.outputPath("initial.png")});
  const controls=stage.getByRole("group",{name:"見本の手"});
  const both=controls.getByRole("button",{name:"両手",exact:true});
  const left=controls.getByRole("button",{name:"左手",exact:true});
  const right=controls.getByRole("button",{name:"右手",exact:true});
  const score=stage.locator("[data-score-midi]");
  const keyGuide=stage.locator(".dojo-keyboard [data-studio-guide]");
  const fixture=(kind==="jazz"?rawJazz:rawOriginal).events[0]!;
  const hands=parts(fixture);
  const expected=asc(fixture.expectedPitches);
  const readScore=()=>values(score,"data-score-midi");
  const readKeyboard=()=>values(keyGuide,"data-midi-note");
  const init=await geometry(stage);
  expect(init.inside).toBe(true);
  const saved=await records(page,kind);
  await expect(both).toHaveAttribute("aria-pressed","true");
  expect(await readScore()).toEqual(expected);
  expect(await readKeyboard()).toEqual(expected);
  const origMarks=await score.evaluateAll(nodes=>nodes.map(e=>[e.getAttribute("data-score-midi"),e.getAttribute("data-score-finger")]));
  await left.click();
  expect(await readScore()).toEqual(hands.left);
  expect(await readKeyboard()).toEqual(hands.left);
  expect(await geometry(stage)).toEqual(init);
  await page.screenshot({path:info.outputPath("left.png")});
  await left.focus();
  await page.keyboard.press("Tab");
  await expect(right).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await readScore()).toEqual(hands.right);
  expect(await readKeyboard()).toEqual(hands.right);
  expect(await geometry(stage)).toEqual(init);
  await page.screenshot({path:info.outputPath("right.png")});
  await both.click();
  expect(await readScore()).toEqual(expected);
  expect(await score.evaluateAll(nodes=>nodes.map(e=>[e.getAttribute("data-score-midi"),e.getAttribute("data-score-finger")]))).toEqual(origMarks);
  expect(await records(page,kind)).toBe(saved);

  const cards=stage.getByTestId(`${kind}-card`);
  const noteGeometry=()=>roll(cards.first()).locator("[data-midi]").evaluateAll(nodes=>nodes.map(n=>({
    pitch:Number(n.getAttribute("data-midi")), from:Number(n.getAttribute("x1")), to:Number(n.getAttribute("x2")),
  })));
  if(kind==="jazz"){
    const spans=await noteGeometry();
    expect(asc(spans.map(n=>n.pitch))).toEqual(expected);
    expect(spans.every(n=>n.from===0&&n.to===100)).toBe(true);
    await page.getByTestId("dojo-stage-2").click();
    await expect(stage).toHaveAttribute("data-jazz-stage","recall");
    await left.click();
    await expect(score).toHaveCount(0);
    await expect(keyGuide).toHaveCount(0);
    await expect(stage.getByTestId("keys-mini-roll")).toHaveCount(0);
    await expect(stage.locator(".dojo-r6-card-beats")).toHaveCount(0);
    await expect(stage.locator("[data-hint]")).toHaveCount(0);
    await page.screenshot({path:info.outputPath("recall-hidden.png")});
    await page.getByTestId("jazz-reveal").click();
    expect(await readScore()).toEqual(hands.left);
    await expect(roll(cards.first())).toBeVisible();
    await expect(roll(cards.nth(1))).toHaveCount(0);
    await expect(cards.first()).toHaveAttribute("data-hint","true");
    await page.screenshot({path:info.outputPath("recall-revealed.png")});
  }else{
    const verifyRoll=async(shift:number)=>{
      const spans=await noteGeometry();
      expect(spans.length).toBe(fixture.struck.length);
      for(const note of fixture.struck){
        const actual=spans.find(n=>n.pitch===note.pitch+shift)!;
        expect(actual.from).toBeCloseTo(100*note.offsetBeats/fixture.durationBeats);
        expect(actual.to).toBeCloseTo(100*Math.min(fixture.durationBeats,note.offsetBeats+note.durationBeats)/fixture.durationBeats);
      }
    };
    await verifyRoll(0);
    await stage.getByRole("combobox",{name:"Original Practice のキー"}).selectOption("1");
    await verifyRoll(1);
    await left.click();
    expect(await readScore()).toEqual(parts(fixture,1).left);
    expect(await records(page,kind)).toBe(saved);
  }
 });
}

test("a different Jazz key/version still sounds and judges both hands while the guide is left-only",async({page})=>{
 await installDojoPianoProbe(page);
 await openDojo(page,"midi");
 await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.getByTestId("dojo-catalogue-category-jazz-progressions").click();
 await page.locator("[data-jazz-item='jazz-progressions-003']").getByTestId("jazz-open").click();
 const stage=page.getByTestId("dojo-jazz");
 await stage.getByRole("button",{name:"通常版",exact:true}).click();
 await page.getByTestId("jazz-key-select").selectOption("3");
 const first=jazzGolden.find(p=>p.id==="jazz-progressions-003-a"&&p.itemTonic===3)!.cards[0]!;
 await expect(stage).toHaveAttribute("data-jazz-id","jazz-progressions-003-a");
 const readScore=()=>values(stage.locator("[data-score-midi]"),"data-score-midi");
 expect(await readScore()).toEqual(asc(first.expectedPitches));
 await stage.getByRole("group",{name:"見本の手"}).getByRole("button",{name:"左手",exact:true}).click();
 const left=await readScore(),right=first.expectedPitches.filter(n=>!left.includes(n));
 expect(left.length).toBeGreaterThan(0);expect(right.length).toBeGreaterThan(0);
 await stage.getByRole("button",{name:"お手本を聴く（L）"}).click();
 await expect.poll(async()=>asc((await pianoNotes(page)).slice(0,first.expectedPitches.length))).toEqual(asc(first.expectedPitches));
 await expect(stage.getByTestId("jazz-card").first()).not.toHaveAttribute("data-playing","true");
 const emit=(ns:number[])=>page.evaluate(ns=>(window as typeof window&{__p12Midi:MidiControl}).__p12Midi.emit(ns,true,40),ns);
 await emit(left);
 await page.waitForTimeout(550);
 await expect(stage).toHaveAttribute("data-jazz-card","0");
 await emit(right);
 await expect(stage).toHaveAttribute("data-jazz-card","1");
 await expect(stage.getByTestId("jazz-laps")).toHaveText("0");
});
