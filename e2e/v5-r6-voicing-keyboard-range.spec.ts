import { expect, test, type Page } from "@playwright/test";

const score = [
  "Key: C major",
  "BPM: 70",
  "| Dm7{D3 A3 C4 F4} | Cmaj7{C3 G3 B3 E7} | F7{F3 A3 Eb4 C8} | A7{A3 E4 G4 C#7} |",
].join("\n");
type MidiFixture = {
  connect(): Promise<void>;
  emit(notes: number[], on: boolean, spacing: number): void;
};

async function openSavedScore(page: Page, input=score) {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await page.goto("/?p104=none&p528Direct=1&p12=midi");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
  const form = page.getByTestId("text-progression-capture");
  await form.getByTestId("text-progression-name").fill("高いガイド音の検証");
  await form.getByTestId("text-progression-input").fill(input);
  await form.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("vault-preview")).toContainText("高いガイド音の検証");
  await page.locator('[data-nav="voicing-loop"]').click();
  await page.getByTestId("voicing-loop-preview-practice").click();
  const view = page.getByTestId("voicing-loop-workspace");
  await expect(view.getByTestId("voicing-loop-current-panel")).toBeVisible();
  await view.getByTestId("voicing-loop-source-group").locator("summary").click();
  await view.getByRole("radio", { name: "保存した音", exact: true }).click();
  await view.getByRole("radio", { name: "覚える（Voicing表示）", exact: true }).click();
  await view.getByRole("radio", {name:"88鍵",exact:true}).click();
  return view;
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test("R6 Voicing Learns literal high notes without moving at " + viewport.width, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const view = await openSavedScore(page);
    const detail = view.getByTestId("voicing-loop-detail");
    const keys = detail.locator('[data-keyboard-layout="wide-88"] svg').first();
    const order = () => keys.locator("[data-midi-note]").evaluateAll(nodes =>
      nodes.map(node => Number(node.getAttribute("data-midi-note"))).sort((a,b) => a-b));
    const cards = view.getByTestId("voicing-loop-event");
    const bounds = Array.from({ length: 88 }, (_, i) => 21 + i);
    await expect.poll(order).toEqual(bounds);
    await expect(keys).toBeInViewport({ ratio: 1 });
    await expect(detail.getByRole("heading")).toHaveText("鍵盤 — 88鍵 / A1–C9");
    const octavePrint = await keys.locator("[data-c-label]").evaluateAll(nodes => nodes.map(node=>{
      const r=node.getBoundingClientRect(), svg=node.closest("svg")!.getBoundingClientRect();
      const key=node.parentElement!.querySelector("rect")!.getBoundingClientRect();
      return {label:node.textContent,font:parseFloat(getComputedStyle(node).fontSize),height:r.height,
        bedMargin:svg.bottom-r.bottom,inside:r.top>=key.top&&r.bottom<=key.bottom+1&&r.left>=key.left-2&&r.right<=key.right+2};
    }));
    const center=octavePrint.find(x=>x.label==="C4");
    expect(center).toMatchObject({font:viewport.width===1440?17:15,inside:true});
    expect(center?.height).toBeGreaterThan(7);
    expect(octavePrint).toHaveLength(8);
    await page.screenshot({path:info.outputPath("octave-print-initial.png"),animations:"disabled"});
    await info.attach("octave-print-geometry",{body:JSON.stringify(octavePrint),contentType:"application/json"});

    for (const [index, note, fl] of [[1, 100, "E8"], [2, 108, "C9"], [3, 97, "Db8"]] as const) {
      await cards.nth(index).click();
      await expect(cards.nth(index)).toHaveAttribute("aria-current", "step");
      const key = keys.locator('[data-midi-note="' + note + '"]');
      await expect(key).toHaveAttribute("data-guide-hand", /left|right/);
      // D-flat spelling in a C major chart is acceptable; numeric MIDI is exact.
      await expect(key.locator("title")).toContainText(fl === "Db8" ? /Db8|C#8/ : fl);
      expect(await order()).toEqual(bounds);
    }

    await page.waitForFunction(() => typeof (window as unknown as { __p12Midi?: MidiFixture }).__p12Midi?.connect === "function");
    await page.evaluate(() => (window as unknown as { __p12Midi: MidiFixture }).__p12Midi.connect());
    const high = keys.locator('[data-midi-note="97"]');
    const tick = (on: boolean) => page.evaluate(on => {
      (window as unknown as { __p12Midi: MidiFixture }).__p12Midi.emit([97], on, 0);
    }, on);
    await tick(true);
    await expect(high).toHaveAttribute("data-visual-state", /held/);
    await tick(false);
    await expect(high).toHaveAttribute("data-visual-state", "guide");
    expect(await order()).toEqual(bounds);

    await view.getByRole("radio", { name: "思い出す（コード名のみ）", exact: true }).click();
    await expect.poll(order).toEqual(Array.from({ length: 88 }, (_, i) => 9 + i));
    await expect(detail.getByRole("heading")).toHaveText("鍵盤 — 88鍵 / A0–C8");
    await expect(keys.locator("[data-guide-hand], [data-finger-label], [data-studio-guide]")).toHaveCount(0);
  });

  test("R6 Voicing renders MIDI107 after an actual +2 octave shift at " + viewport.width,async({page},info)=>{
    await page.setViewportSize(viewport);
    const view=await openSavedScore(page,"Key: C major\nBPM: 70\n| Cmaj7{C4 E4 G4 B5} |");
    const scope=view.getByTestId("voicing-loop-detail").locator('[data-keyboard-layout="wide-88"] svg').first();
    const shown=()=>scope.locator("[data-midi-note][data-studio-guide]").evaluateAll(nodes=>nodes.map(node=>Number(node.getAttribute("data-midi-note"))).sort((a,b)=>a-b));
    await expect.poll(shown).toEqual([60,64,67,83]);
    const plus=view.getByRole("group",{name:"オクターブ",exact:true}).getByRole("button",{name:"1オクターブ上げる",exact:true});
    await plus.click();
    await plus.click();
    await expect.poll(shown).toEqual([84,88,91,107]);
    const high=scope.locator('[data-midi-note="107"]');
    await expect(high).toHaveAttribute("data-guide-hand",/left|right/);
    const keyInk=await high.evaluate(group=>{
      const svg=group.closest("svg")!;
      const s=svg.getBoundingClientRect();
      const visible=[Math.max(0,s.left),Math.max(0,s.top),Math.min(innerWidth,s.right),Math.min(innerHeight,s.bottom)];
      for(let n: Element|null=svg.parentElement;n;n=n.parentElement){
        const css=getComputedStyle(n),r=n.getBoundingClientRect();
        const x=r.left+n.clientLeft,y=r.top+n.clientTop;
        if(/^(hidden|clip|auto|scroll)$/.test(css.overflowX)){visible[0]=Math.max(visible[0]!,x);visible[2]=Math.min(visible[2]!,x+n.clientWidth);}
        if(/^(hidden|clip|auto|scroll)$/.test(css.overflowY)){visible[1]=Math.max(visible[1]!,y);visible[3]=Math.min(visible[3]!,y+n.clientHeight);}
      }
      const outline=group.querySelector("rect:first-of-type")!.getBoundingClientRect();
      const fill=group.querySelector("rect:nth-of-type(2)")!.getBoundingClientRect();
      const finger=group.querySelector<SVGElement>("[data-finger-label]")!;
      const glyph=finger.getBoundingClientRect();
      const clip=(r:DOMRect)=>[visible[0]!-r.left,visible[1]!-r.top,r.right-visible[2]!,r.bottom-visible[3]!].map(n=>Math.max(0,n));
      const x=fill.left+fill.width/2,y=fill.top+fill.height*.7,at=document.elementFromPoint(x,y);
      return {outline:outline.toJSON(),fill:fill.toJSON(),glyph:glyph.toJSON(),visible,
        fillClip:clip(fill),glyphClip:clip(glyph),text:finger.textContent,hit:!!at&&group.contains(at)};
    });
    await page.screenshot({path:info.outputPath("actual-plus-two-high-107.png"),animations:"disabled"});
    await info.attach("actual-high-107-physical-key",{body:JSON.stringify(keyInk),contentType:"application/json"});
    await expect(scope).toBeInViewport({ratio:1});
    expect(keyInk.hit).toBe(true);
    expect(keyInk.text).toMatch(/^R[1-5]$/);
    expect(keyInk.glyph.height).toBeGreaterThanOrEqual(7);
    expect(keyInk.glyphClip.every(x=>x<=.5),JSON.stringify(keyInk)).toBe(true);
    expect(keyInk.fillClip.every(x=>x<=1),JSON.stringify(keyInk)).toBe(true);
  });
}
