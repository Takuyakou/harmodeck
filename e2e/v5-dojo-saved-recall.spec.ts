import { expect, test } from "@playwright/test";

test("R6 saved recall fits five masked cards and preserves the real hint and position", async ({ page }) => {
  await page.setViewportSize({width:768,height:640});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await page.goto("/?p12=no-midi&p104=none&p528Direct=1");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button",{name:"テキスト",exact:true}).click();
  const form=page.getByTestId("text-progression-capture");
  await form.getByTestId("text-progression-name").fill("丸サ進行");
  await form.getByTestId("text-progression-input").fill("| Bbmaj7{Bb2 A3 D4 F4} | A7{A2 G3 C#4 E4} | Dm7{D3 C4 F4 A4} | Cm7{C3 Bb3 Eb4 G4} F7{F3 A3 Eb4 G4} |");
  await form.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("vault-preview")).toContainText("丸サ進行");
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.getByRole("button",{name:"自分の進行",exact:true}).click();
  await page.getByRole("button",{name:"全体を練習する",exact:true}).click();

  const stage=page.locator('[data-r6-local-stage="saved"]');
  const strip=stage.getByRole("group",{name:"進行のコード"});
  const cards=strip.getByRole("button");
  const labels=cards.locator("strong");
  const answers=stage.locator(".keys-roll-note,[data-score-midi],[data-finger-label],[data-answer-marker],[data-studio-guide]");
  await expect(labels.first()).toContainText("B♭maj7");
  for (let i=0;i<5;i+=1) {
    await stage.getByRole("button",{name:"弾けた（Y）",exact:true}).click();
    await stage.getByRole("button",{name:"次へ（Enter）",exact:true}).click();
  }
  await stage.getByRole("button",{name:"覚えた（Enter）",exact:true}).click();
  await expect(stage).toHaveAttribute("data-dojo-cursor",/:recall:/);
  await expect(labels).toHaveText(["?","?","?","?","?"]);
  await expect(answers).toHaveCount(0);
  await expect(cards.first()).toHaveAttribute("data-current","true");
  for(let i=0;i<5;i+=1) await expect(cards.nth(i)).toHaveAccessibleName(`${i+1}番目のコードをヒントとして聴く`);
  expect(await strip.evaluate(row=>row.scrollWidth-row.clientWidth)).toBeLessThanOrEqual(1);
  expect(await strip.evaluate(row=>row.scrollLeft)).toBe(0);

  const geometry=await stage.evaluate(el=>{
    const row=el.querySelector(".dojo-r6-saved-cards")!, staff=el.querySelector(".dojo-score")!, piano=el.querySelector(".dojo-keyboard svg")!;
    const visible=(target:Element)=>{
      const rect=target.getBoundingClientRect();
      let left=0,top=0,right=innerWidth,bottom=innerHeight;
      for(let ancestor=target.parentElement;ancestor;ancestor=ancestor.parentElement){
        const css=getComputedStyle(ancestor), box=ancestor.getBoundingClientRect();
        if (["hidden","clip","auto","scroll"].includes(css.overflowX)) {
          left=Math.max(left,box.left+ancestor.clientLeft); right=Math.min(right,box.left+ancestor.clientLeft+ancestor.clientWidth);
        }
        if (["hidden","clip","auto","scroll"].includes(css.overflowY)) {
          top=Math.max(top,box.top+ancestor.clientTop); bottom=Math.min(bottom,box.top+ancestor.clientTop+ancestor.clientHeight);
        }
      }
      return Math.max(0,left-rect.left,top-rect.top,rect.right-right,rect.bottom-bottom);
    };
    return {clipping:[...Array.from(row.children),staff,piano].map(visible),staffRight:staff.getBoundingClientRect().left>=row.getBoundingClientRect().right-1};
  });
  expect(geometry.staffRight).toBe(true);
  expect(Math.max(...geometry.clipping)).toBeLessThanOrEqual(1);

  await stage.getByRole("button",{name:"答えを見る（Space）",exact:true}).click();
  await expect(labels.first()).toContainText("B♭maj7");
  await expect(labels.nth(1)).toHaveText("?");
  await expect(stage.locator("[data-score-midi]").first()).toBeAttached();
  await expect(cards.first()).toHaveAttribute("data-current","true");
});
