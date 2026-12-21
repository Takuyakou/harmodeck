import { expect, test } from "@playwright/test";

test("v1 songs retain completion, favorite and resume across v2 migration and deletion undo",async({page})=>{
  await page.goto("/?p12=midi");
  await page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const r=indexedDB.open("harmodeck-song-practice",1);
      r.onupgradeneeded=()=>{
        for(const name of ["sources","positions","plans"]) r.result.createObjectStore(name);
      };
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    const tx=db.transaction(["sources","positions","plans"],"readwrite");
    const id="fixture",title="Synthetic phrase",assign={roles:["split"],split:60};
    tx.objectStore("sources").put({id,title,m:4,denominator:4,bars:2,tempos:[{t:0,bpm:95}],
      tracks:[{label:"Piano",notes:[{k:60,t:0,d:1,v:1}]}]},id);
    const position={id,assign,guided:true,start:0,end:8,land:true};
    tx.objectStore("positions").put({...position,title},id);
    tx.objectStore("positions").put(position,"active");
    const key=JSON.stringify([id,JSON.stringify([assign.roles,60]),0,8,true,"auto"]);
    tx.objectStore("plans").put({finished:true,done:["listen"],best:1},key);
    tx.objectStore("plans").put({finished:true},JSON.stringify(["other","test"]));
    await new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
    db.close();
  });
  await page.locator('[data-nav="song-practice"]').click();
  await expect(page.locator(".shelfRow .state")).toHaveText("習得済み");
  const favorite=page.locator('.shelfDetail button[aria-label="お気に入り"]');
  await favorite.evaluate(b=>{
    if(!(b instanceof HTMLButtonElement)) throw new Error("Missing favorite button");
    b.click();b.click();
  });
  await expect.poll(async()=>page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>(ok=>{
      const r=indexedDB.open("harmodeck-song-practice");r.onsuccess=()=>ok(r.result);
    });
    const get=db.transaction("songs").objectStore("songs").get("fixture");
    const flag=await new Promise<boolean>(ok=>{get.onsuccess=()=>ok(get.result.favorite);});
    db.close();
    return flag;
  })).toBe(false);
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed","true");
  await page.reload();
  await page.locator('[data-nav="song-practice"]').click();
  await expect(favorite).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".shelfRow .state")).toHaveText("習得済み");
  await page.locator('.shelfItem .shelfMenuHost button[aria-haspopup="menu"]').click();
  await page.getByRole("menuitem",{name:"曲を削除"}).click();
  await page.getByRole("dialog").getByRole("button",{name:/削除/}).click();
  await expect(page.locator(".shelfRow")).toHaveCount(0);
  const status=()=>page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>(ok=>{
      const r=indexedDB.open("harmodeck-song-practice");r.onsuccess=()=>ok(r.result);
    });
    const tx=db.transaction(["positions","plans"]);
    const active=tx.objectStore("positions").get("active"),plans=tx.objectStore("plans").count();
    await new Promise<void>(ok=>{tx.oncomplete=()=>ok();});
    db.close();
    return [db.version,active.result?.id??null,plans.result];
  });
  expect(await status()).toEqual([2,null,1]);
  await page.getByRole("button",{name:"元に戻す"}).click();
  await expect(favorite).toHaveAttribute("aria-pressed","true");
  expect(await status()).toEqual([2,"fixture",2]);
  await page.evaluate(async()=>{
    await new Promise<void>((resolve,reject)=>{
      const upgrade=indexedDB.open("harmodeck-song-practice",3);
      upgrade.onsuccess=()=>{upgrade.result.close();resolve();};
      upgrade.onerror=()=>reject(upgrade.error);
      upgrade.onblocked=()=>reject(new Error("Old database connection is still open"));
    });
  });
  await expect(page.getByRole("alert")).toContainText("保存先との接続が切れました");
  await expect(page.locator(".songWelcome .drop")).toBeDisabled();
});
