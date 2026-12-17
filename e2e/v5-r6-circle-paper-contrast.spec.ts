import { expect, test, type Locator } from "@playwright/test";
import { openDojo } from "./helpers/p12";

async function contrast(inks:Locator,under:"self"|"wheel"|"modal"){
  return inks.evaluateAll((items,underlay)=>{
    const ctx=document.createElement("canvas").getContext("2d")!;
    const luminance=(color:string)=>{
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle=color;
      ctx.fillRect(0,0,1,1);
      const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
      if(a!==255)throw new Error(`Expected an opaque ink or background, got ${color}`);
      const channel=(n:number)=>{
        const l=n/255;
        return l<=0.04045?l/12.92:((l+0.055)/1.055)**2.4;
      };
      return 0.2126*channel(r!)+0.7152*channel(g!)+0.0722*channel(b!);
    };
    return items.map(el=>{
      const css=getComputedStyle(el);
      const background=underlay==="wheel"
        ?getComputedStyle(el.closest(".hl-wheel")!.querySelector(".hl-wheel-ring-inner")!).fill
        :underlay==="modal"?getComputedStyle(el.closest(".hl-cof-wheel-dialog")!).backgroundColor
        :css.backgroundColor;
      const values=[luminance(css.color),luminance(background)].sort((a,b)=>b-a);
      return {text:el.textContent,ink:css.color,background,ratio:(values[0]!+0.05)/(values[1]!+0.05)};
    });
  },under);
}

for(const size of [{width:1440,height:900},{width:768,height:640}]){
  test(`Paper Circle scale strokes and real wheel center are readable at ${size.width}×${size.height}`,async({page},info)=>{
    await page.setViewportSize(size);
    await page.addInitScript(()=>localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await openDojo(page,"no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button",{name:"和声ラボ",exact:true}).click();
    await page.getByTestId("harmony-lab-map-cof").click();
    const stage=page.getByTestId("harmony-lab-cof");
    const fingers=stage.locator(".hl-cof-finger");
    const sig=stage.getByTestId("cof-sig-badge");
    const trigger=stage.getByTestId("cof-wheel-trigger");
    await expect(page.locator("html")).toHaveAttribute("data-app-skin","paper");
    await expect(stage).toHaveAttribute("data-step","1");
    await expect(stage.getByRole("heading",{name:"C メジャー",exact:true})).toBeVisible();
    await expect(fingers).toHaveText(["1","2","3","1","2","3","4","5"]);
    for(const finger of await fingers.all())await expect(finger).toBeInViewport({ratio:1});
    const right=await contrast(fingers,"self");
    await stage.getByTestId("cof-fingering-hand-left").click();
    await expect(fingers).toHaveText(["5","4","3","2","1","3","2","1"]);
    const left=await contrast(fingers,"self");
    await expect(sig).toBeInViewport({ratio:1});
    const signature=await contrast(sig,"self");
    const wheel=stage.getByTestId("cof-wheel");
    let inline:Awaited<ReturnType<typeof contrast>>=[];
    if(size.width===1440){
      await expect(wheel.locator(".hl-wheel-center b")).toHaveText("C");
      await expect(wheel.locator(".hl-wheel-center span")).toHaveText("メジャー");
      await expect(wheel.locator(".hl-wheel-center b")).toBeInViewport({ratio:1});
      inline=await contrast(wheel.locator(".hl-wheel-center :is(b,span)"),"wheel");
    }else await expect(wheel).toBeHidden();
    await trigger.click();
    const modal=page.getByRole("dialog",{name:"5度圏ホイール",exact:true});
    const center=modal.getByTestId("cof-wheel-modal").locator(".hl-wheel-center b");
    await expect(center).toHaveText("C");
    await expect(center).toBeInViewport({ratio:1});
    await expect(modal.getByTestId("cof-wheel-modal-key-0")).toBeFocused();
    const modalCenter=await contrast(center,"modal");
    const measured=[...right,...left,...signature,...inline,...modalCenter];
    expect(measured).toHaveLength(size.width===1440?20:18);
    expect(Math.min(...measured.map(item=>item.ratio))).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(stage.getByTestId("harmony-lab-cof-inputs")).toHaveText("入力 0 / 19");
    await info.attach("paper-circle-contrast",{body:JSON.stringify(measured),contentType:"application/json"});
  });
}
