import { expect, test } from "@playwright/test";

type Snapshot = { id: string; blockId: string; memo: string; chords: unknown[] };
declare global {
  interface Window {
    syntheticOverwrite: { attempts: { row: Snapshot; acknowledged: boolean }[]; stored?: Snapshot; failNext: boolean; restoredReadCount: number };
  }
}

const sourceName = "合成の循環進行";
const editedName = "循環進行の編集後";
const injectedFailure = "合成試験：Deckの書き込み確定に失敗しました。";

for (const size of [{width:1440,height:900},{width:768,height:640}]) {
  for (const route of ["toolbar", "local"] as const) {
    test(`R6 acknowledged Deck overwrite preserves draft and retries one real file at ${size.width}, ${route}`, async ({page},info)=>{
      await page.setViewportSize(size);
      await page.emulateMedia({reducedMotion:route==="local"?"reduce":"no-preference"});
      await page.addInitScript(({sourceName,editedName,injectedFailure})=>{
        localStorage.setItem("loop-vault:app-skin:v1","paper");
        const state=window.syntheticOverwrite={attempts:[],failNext:true,restoredReadCount:0} as Window["syntheticOverwrite"];
        // BrowserMemoryVaultStorage itself forgets files on reload. Preserve only
        // acknowledged bytes at the known final synthetic path, then let the new
        // app instance read those exact bytes through the real repository.
        const snapshotKey="r6-test-confirmed-vault";
        const isFinal=(key:unknown)=>typeof key==="string"&&key.endsWith("/txt-jazz-v3/data.json");
        const set=Map.prototype.set, get=Map.prototype.get, has=Map.prototype.has;
        Map.prototype.has=function(key:unknown){return has.call(this,key)||(isFinal(key)&&sessionStorage.getItem(snapshotKey)!==null);};
        Map.prototype.get=function(key:unknown){
          const value=get.call(this,key);
          if(value!==undefined||!isFinal(key))return value;
          const saved=sessionStorage.getItem(snapshotKey);
          if(saved!==null)state.restoredReadCount++;
          return saved??undefined;
        };
        Map.prototype.set=function(key:unknown,value:unknown){
          if(isFinal(key)&&typeof value==="string"&&value.includes(sourceName)){
            const vault=JSON.parse(value) as {ideas:{title:string;id:string;progressionBlocks:{id:string;memo?:string;chords:unknown[]}[]}[]};
            const row=vault.ideas.find(idea=>idea.title===sourceName);
            const block=row?.progressionBlocks?.[0];
            if(row&&block){
              const next={id:row.id,blockId:block.id,memo:block.memo??"",chords:block.chords};
              if(next.memo.includes(editedName)){
                const fail=state.failNext;
                state.failNext=false;
                state.attempts.push({row:next,acknowledged:!fail});
                if(fail)throw Error(injectedFailure);
              }
              const committed=set.call(this,key,value);
              sessionStorage.setItem(snapshotKey,value);
              state.stored=next;
              return committed;
            }
          }
          return set.call(this,key,value);
        };
      },{sourceName,editedName,injectedFailure});
      // Start with a genuine empty repository; ?p104=none would overwrite the
      // repository values with empty fixture data again at every app boot.
      await page.goto("/?p12=no-midi");
      await page.locator('[data-nav="capture"]').click();
      await page.getByTestId("capture-input-mode").getByRole("button",{name:"テキスト",exact:true}).click();
      await page.getByTestId("text-progression-name").fill(sourceName);
      await page.getByTestId("text-progression-input").fill("Key: Bb major\nBPM: 120\n| Bbmaj7 | Gm7 | Cm7 | F7 |");
      await page.getByTestId("text-progression-save").click();
      const preview=page.getByTestId("vault-preview");
      await preview.getByRole("button",{name:"開いて編集",exact:true}).click();
      await expect.poll(()=>page.evaluate(()=>window.syntheticOverwrite.stored?.id)).toBeTruthy();
      const before=(await page.evaluate(()=>window.syntheticOverwrite.stored))!;
      const workspace=page.getByTestId("correction-workspace");
      const form=workspace.getByTestId("correction-save-form");
      const save=form.getByRole("button",{name:"上書き保存",exact:true});
      await workspace.getByTestId("correction-card").nth(1).click();
      const selected=workspace.getByTestId("correction-card").nth(1);
      await workspace.getByTestId("progression-title").click();
      const name=workspace.getByRole("textbox",{name:"進行の題名",exact:true});
      await name.fill(editedName);
      await name.press("Enter");
      await expect(save).toBeEnabled();
      const localBack=workspace.getByRole("button",{name:"Deck",exact:true});
      const home=page.locator('[data-nav="home"]');
      const confirm=page.getByRole("dialog",{name:"変更を保存しますか？",exact:true});

      if(route==="local"){
        await localBack.click();
        await confirm.getByRole("button",{name:"保存して移る",exact:true}).click();
        await expect(confirm).toContainText(injectedFailure);
        await expect(confirm.getByRole("button",{name:"保存して移る",exact:true})).toBeEnabled();
        await page.keyboard.press("Escape");
        await expect(confirm).toBeHidden();
      }else{
        await save.click();
      }
      const error=form.getByTestId("progression-overwrite-error");
      await expect(error).toHaveText(`未保存：${injectedFailure}`);
      await expect(save).toBeEnabled();
      await expect(form).not.toContainText("保存済み");
      await expect(workspace.getByTestId("progression-title")).toContainText(editedName);
      await expect(selected).toHaveAttribute("aria-pressed","true");
      await expect(workspace.getByTestId("correction-undo")).toBeEnabled();
      const prior=await page.evaluate(()=>window.syntheticOverwrite);
      expect(prior.attempts).toHaveLength(1);
      expect(prior.attempts[0]!.acknowledged).toBe(false);
      expect(prior.stored).toEqual(before);
      await expect(error).toBeInViewport({ratio:1});
      await expect(save).toBeInViewport({ratio:1});
      const actions=workspace.getByTestId("correction-card-actions");
      await expect(actions.locator('[data-merge="previous"]')).toHaveAccessibleName(/^前(のカード)?と結合$/);
      await expect(actions.locator('[data-merge="next"]')).toHaveAccessibleName(/^次(のカード)?と結合( M)?$/);
      const merge=await actions.locator("[data-merge]").evaluateAll(buttons=>buttons.map(button=>{
        const panel=button.closest(".lv-cw-insp-scroll")!;
        const clip=panel.getBoundingClientRect(),rect=button.getBoundingClientRect();
        const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
        return {direction:button.getAttribute("data-merge"),scrollTop:panel.scrollTop,
          fits:rect.top>=clip.top-.5&&rect.bottom<=clip.bottom+.5&&rect.left>=clip.left-.5&&rect.right<=clip.right+.5,
          hit:!!hit&&button.contains(hit),enabled:!(button as HTMLButtonElement).disabled};
      }));
      expect(merge).toEqual([
        {direction:"previous",scrollTop:0,fits:true,hit:true,enabled:true},
        {direction:"next",scrollTop:0,fits:true,hit:true,enabled:true},
      ]);
      await page.screenshot({path:info.outputPath("dirty-not-acknowledged.png"),animations:"disabled"});
      const rail=workspace.locator(".lv-cw-insp-scroll");
      const railBounds=await rail.boundingBox();
      expect(railBounds).not.toBeNull();
      await page.mouse.move(railBounds!.x+railBounds!.width/2, railBounds!.y+railBounds!.height/2);
      await page.mouse.wheel(0,200);
      await expect.poll(()=>rail.evaluate(panel=>panel.scrollTop)).toBeGreaterThan(0);
      await expect(workspace.getByTestId("correction-save-form").getByRole("button",{name:"上書き保存",exact:true})).toBeInViewport({ratio:1});
      await page.mouse.wheel(0,-500);
      await expect.poll(()=>rail.evaluate(panel=>panel.scrollTop)).toBe(0);

      // Canceling a deliberate leave never takes a second write or loses the draft.
      await home.click();
      await expect(confirm).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(confirm).toBeHidden();
      await expect(save).toBeEnabled();
      expect((await page.evaluate(()=>window.syntheticOverwrite)).attempts).toHaveLength(1);

      if(route==="local")await localBack.click();else await home.click();
      await confirm.getByRole("button",{name:"保存して移る",exact:true}).click();
      if(route==="local")await expect(page.getByTestId("vault-preview")).toBeVisible();
      else await expect(home).toHaveAttribute("aria-current","page");
      await expect(workspace).toHaveCount(0);
      const recorded=await page.evaluate(()=>window.syntheticOverwrite);
      expect(recorded.attempts).toHaveLength(2);
      expect(recorded.attempts.map(a=>a.acknowledged)).toEqual([false,true]);
      expect(recorded.attempts[0]!.row).toEqual(recorded.attempts[1]!.row);
      expect(recorded.stored?.id).toBe(before.id);
      expect(recorded.stored?.blockId).toBe(before.blockId);
      expect(recorded.stored?.memo).toContain(editedName);
      expect(recorded.stored?.chords).toEqual(before.chords);
      const durable=await page.evaluate(({sourceName,ideaId,blockId})=>{
        const vault=JSON.parse(sessionStorage.getItem("r6-test-confirmed-vault")!) as {ideas:{id:string;title:string;progressionBlocks:{id:string;memo:string;chords:{chord:{label:string}}[]}[]}[]};
        const titles=vault.ideas.filter(row=>row.title===sourceName);
        const matchingId=titles.filter(row=>row.id===ideaId);
        const blocks=matchingId.flatMap(row=>row.progressionBlocks.filter(block=>block.id===blockId));
        return {titles:titles.length,ideas:matchingId.length,blocks:blocks.length,memo:blocks[0]?.memo,labels:blocks[0]?.chords.map(chord=>chord.chord.label.replace(/♭/g,"b"))};
      },{sourceName,ideaId:before.id,blockId:before.blockId});
      expect(durable).toMatchObject({titles:1,ideas:1,blocks:1,labels:["Bbmaj7","Gm7","Cm7","F7"]});
      expect(durable.memo).toContain(editedName);
      expect(recorded.restoredReadCount).toBe(0);
      await page.reload();
      await expect.poll(()=>page.evaluate(()=>window.syntheticOverwrite.restoredReadCount)).toBeGreaterThan(0);
      await page.locator('[data-nav="vault"]').click();
      const rows=page.locator(".lv-vault-row");
      await expect(rows).toHaveCount(1);
      // The Deck row names the song; the editor names this particular block.
      // Select by the composite ID, then verify both labels on their own surface.
      const storedRow=rows.first();
      await expect(storedRow).toHaveAttribute("data-row-id",`${before.id}:${before.blockId}`);
      await expect(storedRow.locator(".lv-vault-progression-primary")).toHaveText(sourceName);
      await storedRow.getByRole("button",{name:"開いて編集",exact:true}).click();
      await expect(workspace.getByTestId("progression-title")).toContainText(editedName);
      await expect(workspace.getByTestId("correction-card")).toHaveCount(4);
      expect(await workspace.getByTestId("correction-card").evaluateAll(nodes=>nodes.map(
        node=>node.querySelector("[data-full-name]")?.getAttribute("data-full-name")?.replace(/♭/g,"b")
      ))).toEqual(["Bbmaj7","Gm7","Cm7","F7"]);
      await expect(form).toContainText("保存済み");
      await expect(save).toBeDisabled();
      await page.screenshot({path:info.outputPath("reopened-confirmed-record.png"),animations:"disabled"});
      await info.attach("actual-rename-outcome",{body:JSON.stringify({
        width:size.width,route,renderedDraftKept:true,undoKept:true,priorStorageUntouched:true,failThenAck:true,
        sameIdea:true,sameProgression:true,chordsUnchanged:true,finalActionOnce:true,
        mergeControlsAfterFailure:merge,inspectorScrollWorks:true,reloadedFromAcknowledgedSyntheticBytes:true,uniqueIdea:durable.ideas,uniqueBlock:durable.blocks,labels:durable.labels,
      }),contentType:"application/json"});
    });
  }
}
