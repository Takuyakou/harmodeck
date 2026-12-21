import { expect, test } from "@playwright/test";

for(const viewport of [{width:1440,height:900},{width:768,height:640}]) {
  test(`R6 Voicing pitch lane and physical 88-key finger labels at ${viewport.width}`,async({page})=>{
    await page.setViewportSize(viewport);
    await page.addInitScript(()=>localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button",{name:"テキスト",exact:true}).click();
    const capture=page.getByTestId("text-progression-capture");
    await capture.getByTestId("text-progression-name").fill("循環進行");
    await capture.getByTestId("text-progression-input").fill("| Bbmaj7{Bb2 A3 D4 F4} | Gm7{G3 Bb3 D4 F4} | Cm7{C3 Bb3 Eb4 G4} | F7{F3 A3 Eb4 G4} |");
    await capture.getByTestId("text-progression-save").click();
    await expect(page.getByTestId("vault-preview")).toContainText("循環進行");
    await page.locator('[data-nav="voicing-loop"]').click();
    await page.getByTestId("voicing-loop-preview-practice").click();
    const studio=page.getByTestId("voicing-loop-workspace");
    const detail=studio.getByTestId("voicing-loop-detail");
    const keys=detail.locator('[data-keyboard-layout="wide-88"] svg').first();
    const fingers=keys.locator("[data-readable-finger] [data-finger-label]");
    await studio.getByRole("radio",{name:"覚える（Voicing表示）",exact:true}).click();
    await studio.getByRole("radio",{name:"88鍵",exact:true}).click();
    const mode=studio.getByTestId("voicing-loop-display-group");
    const showFingering=mode.getByRole("button",{name:"運指",exact:true});
    if(await showFingering.getAttribute("aria-pressed")!=="true")await showFingering.click();
    await expect(fingers.first()).toBeAttached();
    await expect(keys.locator("[data-midi-note]")).toHaveCount(88);
    await expect(keys).toBeInViewport({ratio:1});
    await expect(studio.getByTestId("voicing-loop-transport")).toBeInViewport({ratio:1});
    const glyphs=await fingers.evaluateAll(nodes=>nodes.map(el=>{
      const text=el.getBoundingClientRect(), key=el.closest("[data-midi-note]")!.querySelector("rect")!.getBoundingClientRect();
      return { width:text.width,height:text.height,inside:text.left>=key.left-1&&text.right<=key.right+1&&text.bottom<=key.bottom+1&&text.top>=key.top-1};
    }));
    expect(glyphs.length).toBeGreaterThanOrEqual(3);
    expect(glyphs.every(g=>g.height>=8&&g.width>=5&&g.inside),JSON.stringify(glyphs)).toBe(true);

    const rollCards=studio.locator('[data-testid="voicing-loop-event"][data-roll-lane="true"]');
    await expect(rollCards).toHaveCount(4);
    if(viewport.width===1440) {
      const collision=await rollCards.evaluateAll(cards=>cards.map(card=>{
        const roll=card.querySelector(".keys-mini-roll")!.getBoundingClientRect();
        const title=card.querySelector(".lv-vl-event-title")!.getBoundingClientRect();
        const text=[...card.querySelectorAll('[data-testid="voicing-loop-event-timing"],.lv-vl-event-degree')].map(el=>el.getBoundingClientRect());
        return roll.height>=10&&roll.top>=title.bottom-1&&text.every(rect=>roll.bottom<=rect.top+1);
      }));
      expect(collision).toEqual([true,true,true,true]);
    } else await expect(rollCards.locator(".keys-mini-roll").first()).toBeHidden();

    const bed=await keys.boundingBox();
    await studio.getByRole("radio",{name:"思い出す（コード名のみ）",exact:true}).click();
    await expect(studio.getByTestId("keys-mini-roll")).toHaveCount(0);
    await expect(keys.locator("[data-readable-finger],[data-finger-label],[data-studio-guide]")).toHaveCount(0);
    await expect(keys.locator("[data-midi-note]")).toHaveCount(88);
    await expect(studio.getByTestId("voicing-loop-transport")).toBeInViewport({ratio:1});
    if(viewport.width===1440)expect(Math.abs((await keys.boundingBox())!.y-bed!.y)).toBeLessThanOrEqual(1);
  });
}
