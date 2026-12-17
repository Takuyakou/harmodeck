// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { CloseDialogHost } from "./CloseDialogHost";
import { showCloseDialogInApp } from "../../store/closeBlocker";

test("the close host waits for acknowledged editor saving, rejects duplicate clicks, and stays open on failure", async () => {
  (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const target=document.createElement("div");
  document.body.append(target);
  const root=createRoot(target);
  let commit!: (value:boolean)=>void;
  const save=vi.fn<()=>Promise<boolean>>()
    .mockImplementationOnce(()=>new Promise(r=>{commit=r;}))
    .mockResolvedValueOnce(true);
  const firstResult=vi.fn();
  const button=(label:string)=>[...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(b=>b.textContent?.trim().startsWith(label))!;
  try{
    await act(async()=>root.render(<CloseDialogHost />));
    await act(async()=>{
      const answer=showCloseDialogInApp({kind:"confirm",blocker:{
        title:"変更を保存しますか？",message:"変更が残っています。",confirmLabel:"保存しない",cancelLabel:"戻る",saveLabel:"保存して閉じる",onSave:save,
      }});
      expect(answer).toBeDefined();
      void answer?.then(firstResult);
    });
    await act(async()=>{const control=button("保存して閉じる");control.click();control.click();});
    expect(save).toHaveBeenCalledOnce();
    expect(button("戻る").disabled).toBe(true);
    expect(firstResult).not.toHaveBeenCalled();
    await act(async()=>commit(false));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("ウィンドウは閉じていません");
    expect(button("戻る").disabled).toBe(false);
    expect(firstResult).not.toHaveBeenCalled();
    await act(async()=>button("保存して閉じる").click());
    expect(save).toHaveBeenCalledTimes(2);
    expect(firstResult).toHaveBeenCalledExactlyOnceWith(true);
  }finally{
    await act(async()=>root.unmount());
    target.remove();
  }
});
