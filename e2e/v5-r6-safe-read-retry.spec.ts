import { expect, test, type Page } from "@playwright/test";
import { createMidiFixture } from "./helpers/midiFixture";

declare global {
  interface Window {
    r6HeldMidiRead?: { seen: boolean; finalized: boolean; release: () => void };
    r6DeckRetry?: () => { attached: boolean; original: boolean; reads: number; faults: number; temp: boolean };
  }
}
const bytes=Array.from(createMidiFixture({voiceCount:3}));

async function dropMidi(page:Page,name:string,hold=false){
  await page.locator("[data-capture-midi-drop-zone]:visible").first().evaluate((target,{bytes,name,hold})=>{
    const file=new File([Uint8Array.from(bytes)],name,{type:"audio/midi"});
    if(hold){
      let release!:()=>void;
      const gate=new Promise<void>(resolve=>{release=resolve;});
      const state={seen:false,finalized:false,release};
      window.r6HeldMidiRead=state;
      const realRead=file.arrayBuffer.bind(file);
      Object.defineProperty(file,"arrayBuffer",{async value(){
        state.seen=true;
        await gate;
        const value=await realRead();
        state.finalized=true;
        return value;
      }});
    }
    const transfer=new DataTransfer();transfer.items.add(file);
    target.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:transfer}));
  },{bytes,name,hold});
}

for(const [width,height] of [[1440,900],[768,640]] as const){
  test(`Paper ${width}: canceling a genuine initial MIDI read retains Capture, ignores late completion, and accepts a new file`,async({page},info)=>{
    await page.setViewportSize({width,height});
    await page.addInitScript(()=>localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await page.goto("/?p12=no-midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button",{name:"MIDI",exact:true}).click();
    const zone=page.getByTestId("capture-entry-zone");
    const choosing=zone.getByTestId("capture-choose-midi");
    await expect(choosing).toBeVisible();
    await dropMidi(page,"取り消した入力.mid",true);
    await expect.poll(()=>page.evaluate(()=>window.r6HeldMidiRead?.seen)).toBe(true);
    await expect(zone.getByRole("status")).toContainText("MIDI を読み込んでいます");
    await expect(zone.locator(".lv-capture-album")).toBeVisible();
    const cancel=zone.getByTestId("capture-cancel-midi-reading");
    await expect(cancel).toBeInViewport({ratio:1});
    const slot=await cancel.boundingBox();
    expect(slot).not.toBeNull();
    const hit=await cancel.evaluate(e=>{
      const r=e.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return !!at&&e.contains(at);
    });
    expect(hit).toBe(true);
    await page.screenshot({path:info.outputPath("first-midi-read-with-cancel.png"),animations:"disabled"});
    await cancel.click();
    await expect(choosing).toBeFocused();
    await page.evaluate(()=>window.r6HeldMidiRead?.release());
    await expect.poll(()=>page.evaluate(()=>window.r6HeldMidiRead?.finalized)).toBe(true);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await expect(page.getByTestId("pre-analysis-workspace")).toHaveCount(0);
    await expect(page.getByTestId("capture-midi-read-error")).toHaveCount(0);
    await dropMidi(page,"採用する入力.mid");
    const pre=page.getByTestId("pre-analysis-workspace");
    await expect(pre).toBeVisible();
    await expect(pre.getByText("採用する入力.mid",{exact:true}).first()).toBeVisible();
    await expect(pre.getByText("取り消した入力.mid",{exact:true})).toHaveCount(0);
  });
  test(`Paper ${width}: retry a real initial Deck read failure in place once, preserving the committed bytes`,async({page},info)=>{
    await page.setViewportSize({width,height});
    await page.addInitScript(()=>{
      localStorage.setItem("loop-vault:app-skin:v1","paper");
      const key="loopvault/txt-jazz-v3/data.json";
      const original=JSON.stringify({app:"loopvault",fileVersion:2,settings:{monthlyGoal:1,language:"ja"},ideas:[]});
      const has=Map.prototype.has,get=Map.prototype.get,set=Map.prototype.set;
      let files:Map<unknown,unknown>|undefined,reads=0,faults=0;
      const attach=(target:Map<unknown,unknown>)=>{
        files=target;
        Map.prototype.has=has;
        set.call(target,key,original);
        Map.prototype.get=function(k:unknown){
          if(this===target&&k===key){
            reads++;
            if(faults===0){faults++;throw Error("合成試験：一過性のDeck読み込み失敗");}
          }
          return get.call(this,k);
        };
      };
      Map.prototype.has=function(k:unknown){
        if(k===key&&!files)attach(this);
        return has.call(this,k);
      };
      window.r6DeckRetry=()=>({attached:!!files,original:!!files&&get.call(files,key)===original,reads,faults,temp:!!files&&has.call(files,key+".tmp")});
    });
    await page.goto("/?p12=no-midi");
    expect(await page.evaluate(()=>("__TAURI_INTERNALS__" in window))).toBe(false);
    const problem=page.getByTestId("startup-state");
    await expect(problem.getByRole("heading",{name:"Deck を読み込めませんでした",exact:true})).toBeVisible();
    const retry=problem.getByRole("button",{name:"再試行",exact:true});
    await expect(retry).toBeInViewport({ratio:1});
    await expect.poll(()=>page.evaluate(()=>window.r6DeckRetry?.())).toEqual({attached:true,original:true,reads:1,faults:1,temp:false});
    await page.screenshot({path:info.outputPath("deck-read-failure-retry.png"),animations:"disabled"});
    await retry.click();
    await expect(problem).toHaveCount(0);
    await page.locator('[data-nav="vault"]').click();
    await expect(page.locator("#main-content")).toHaveAttribute("aria-label","Deck");
    await expect(page.getByTestId("first-capture-guide")).toBeVisible();
    expect(await page.evaluate(()=>window.r6DeckRetry?.())).toMatchObject({attached:true,original:true,faults:1,temp:false});
    expect(await page.evaluate(()=>window.r6DeckRetry?.().reads)).toBeGreaterThanOrEqual(2);
  });
}
