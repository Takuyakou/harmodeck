import { expect, test, type Locator } from "@playwright/test";
import { createSavedProgression } from "./helpers/app";

declare global {
  interface Window { syntheticVoicingClipboard: string[]; syntheticVoicingMidiBytes: number[][] }
}

async function measures(preview: Locator) {
  return preview.evaluate(el => {
    const box=el.getBoundingClientRect();
    const clip={left:box.left+el.clientLeft,top:box.top+el.clientTop,
      right:box.left+el.clientLeft+el.clientWidth,bottom:box.top+el.clientTop+el.clientHeight};
    const fits=(rect:DOMRect)=>rect.left>=clip.left-.75&&rect.right<=clip.right+.75&&rect.top>=clip.top-.75&&rect.bottom<=clip.bottom+.75;
    const notice=[...document.querySelectorAll('[data-toast-tone="success"]')]
      .find(node=>node.textContent?.includes("Deck に保存しました"));
    const textRects=(node:Element)=>{
      const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);const ink:DOMRect[]=[];
      while(walker.nextNode()) {
        if(!walker.currentNode.textContent?.trim())continue;
        const range=document.createRange();range.selectNodeContents(walker.currentNode);ink.push(...range.getClientRects());
      }
      return ink;
    };
    return {
      facts:[...el.querySelectorAll(".lv-vl-preview-facts :is(dt,dd)")].map(n=>{
        const r=n.getBoundingClientRect(),ink=textRects(n),style=getComputedStyle(n);
        return {text:n.textContent,rect:r.toJSON(),fits:fits(r),
          textFits:ink.length>0&&ink.every(i=>fits(i)&&i.left>=r.left-.75&&i.right<=r.right+.75),
          ellipsized:style.textOverflow==="ellipsis"&&style.overflowX!=="visible"};
      }),
      notice:notice?.getBoundingClientRect().toJSON(),
      scroll:[el.scrollLeft,el.scrollTop], extra:[el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight],
      controls:[...el.querySelectorAll(".lv-vl-preview-actions button")].map(n=>{
        const r=n.getBoundingClientRect(),center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {label:n.getAttribute("aria-label")||n.textContent?.trim(),rect:r.toJSON(),fits:fits(r),
          textFits:textRects(n).every(fits),hit:!!center&&n.contains(center)};
      }),
    };
  });
}

for(const {skin,recent} of [{skin:"paper",recent:false},{skin:"paper",recent:true},{skin:"moss",recent:true}]){
  test(`R6 ${skin} Voicing narrow ${recent?"recent":"all"} preview actions fit and Copy/Edit really work`,async({page},info)=>{
    await page.setViewportSize({width:768,height:640});
    await page.addInitScript(value=>{
      localStorage.setItem("loop-vault:app-skin:v1",value);
      window.syntheticVoicingClipboard=[];
      Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:(text:string)=>{
        window.syntheticVoicingClipboard.push(text);return Promise.resolve();
      }}});
    },skin);
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await createSavedProgression(page,"合成: 狭い選曲で操作");
    const nav=page.locator('[data-nav="voicing-loop"]');
    await nav.click();
    const preview=page.getByTestId("voicing-loop-preview");
    if(recent){
      await preview.getByTestId("voicing-loop-preview-practice").click();
      await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible();
      await nav.click();
      await expect(page.getByTestId("voicing-loop-resume")).toBeVisible();
      await page.getByTestId("voicing-loop-filter-recent").click();
    }
    await expect(preview.getByRole("heading",{name:"合成: 狭い選曲で操作",exact:true})).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    const recentSave=page.locator('[data-toast-tone="success"]').filter({hasText:"Deck に保存しました"});
    await expect(recentSave).toBeVisible();
    const initial=await measures(preview);
    await page.screenshot({path:info.outputPath(`${skin}-initial.png`),animations:"disabled"});
    await expect(page.locator("html")).toHaveAttribute("data-app-skin",skin);
    const list=await page.getByTestId("voicing-loop-progression-list").boundingBox();
    const pane=await preview.boundingBox();
    expect(pane!.x).toBeGreaterThanOrEqual(list!.x+list!.width);
    expect(pane!.y).toBeCloseTo(list!.y,0);
    expect(initial.controls.every(c=>c.rect.top>=0&&c.rect.bottom<=640)).toBe(true);
    expect(initial.scroll).toEqual([0,0]);
    expect(initial.extra.every(v=>v<=1),JSON.stringify(initial)).toBe(true);
    expect(initial.facts.map(f=>f.text)).toEqual([
      "使える音", "元の MIDI ・ 保存した音 4/4 ・ 自動生成", "保存した日", expect.stringMatching(/^\d{1,2}\/\d{1,2}$/),
    ]);
    expect(initial.facts.every(f=>f.fits&&f.textFits&&!f.ellipsized),JSON.stringify(initial)).toBe(true);
    expect(initial.facts[3]!.rect.top-initial.facts[1]!.rect.top).toBe(12);
    expect(initial.controls).toHaveLength(4);
    expect(initial.notice).toBeDefined();
    expect(initial.controls.every(c=>c.rect.left>=initial.notice!.right)).toBe(true);
    expect(initial.controls.every(c=>c.fits&&c.textFits&&c.hit),JSON.stringify(initial)).toBe(true);
    // Browser press through the live preview; the native boundary is mocked and
    // receives the actual bytes prepared by the product. No OS dialog or DAW is used.
    await page.evaluate(()=>{
      const host=window as Window & {__TAURI_INTERNALS__?:{invoke:(command:string,args?:Record<string,unknown>)=>Promise<unknown>}};
      const previous=host.__TAURI_INTERNALS__;
      window.syntheticVoicingMidiBytes=[];
      host.__TAURI_INTERNALS__={...previous,async invoke(command,args){
        if(command==="plugin:dialog|save")return "synthetic-voicing.mid";
        if(command==="prepare_progression_midi_drag")return {fileName:"synthetic-voicing.mid"};
        if(command==="save_progression_midi"){
          const bytes=args?.bytes as number[];
          window.syntheticVoicingMidiBytes.push(bytes);
          if(previous)host.__TAURI_INTERNALS__=previous;
          else delete host.__TAURI_INTERNALS__;
          return {bytesLength:bytes.length};
        }
        return previous?.invoke(command,args);
      }};
    });
    await preview.locator("[data-midi-export-control] button").click();
    await expect(recentSave).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>window.syntheticVoicingMidiBytes.map(data=>data.slice(0,4)))).toEqual([[77,84,104,100]]);
    await preview.getByRole("button",{name:"コードをコピー",exact:true}).click();
    const clipboard=await page.evaluate(()=>window.syntheticVoicingClipboard);
    expect(clipboard).toHaveLength(1);
    expect(clipboard[0]).toMatch(/\|/);
    await expect(recentSave).toBeVisible();
    await preview.getByTestId("voicing-loop-preview-open").click();
    await expect(page.getByTestId("correction-workspace")).toBeVisible();
    await expect(page.getByTestId("correction-workspace").getByText(/^合成: 狭い選曲で操作（1〜4小節）$/).first()).toBeVisible();
    await info.attach("initial-and-actions",{body:JSON.stringify({initial,copyWrites:clipboard.length,midiWrites:1,openedEdit:true,recent,skin}),contentType:"application/json"});
  });
}
