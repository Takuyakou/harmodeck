import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { BadgeCheck, Headphones, Heart, MoreHorizontal, Piano, Plus, RotateCcw, Search, Square, X } from "lucide-react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Presence } from "../../components/motion/Presence";
import { useOptionalNotify } from "../../components/notifications";
import { SegmentedControl, Select } from "../../components/ui/controls";
import { HoverTip } from "../../components/ui/HoverTip";
import { Cover } from "./Panels";
import { assign, type Entry, type SongLibrary } from "./library";
import { dayLabel, progressOf, shelfRows, stateOf, type ShelfSort, type ShelfTab, type SongMeta } from "./progress";
import { handName, hands, timeline, type Passage, type Song } from "./score";
import type { SongOutput } from "./output";

/** What the list keeps while a song is practised, so the way back lands where it left. */
export interface ShelfView { query:string; tab:ShelfTab; favorite:boolean; sort:ShelfSort; selected?:string; scroll:number }
export const initialShelfView:ShelfView={query:"",tab:"all",favorite:false,sort:"played",scroll:0};
const tabNames={all:"すべて",active:"練習中",mastered:"習得済み",open:"未着手"};
const sortNames:Record<ShelfSort,string>={played:"最近弾いた順",added:"追加した順",title:"曲名順",near:"習得に近い順"};
const meterLine=(r:Pick<SongMeta,"bars"|"bpm"|"m"|"denominator">)=>
  `${r.bars} 小節 · ${r.bpm===undefined?"テンポ変化あり":Math.round(r.bpm)+" BPM"} · ${r.m}/${r.denominator}`;
const unitPassage=(u:number,song:Song):Passage=>({start:u*2*song.m,end:Math.min((u+1)*2*song.m,song.bars*song.m),land:true});
const bars=(p:Passage,m:number)=>{const a=Math.floor(p.start/m)+1,b=Math.ceil(p.end/m);return a===b?`${a} 小節`:`${a}–${b} 小節`;};

interface Detail { id:string; entry:Entry; song:Song; hand:string; speed:number }
export function Shelf({store,rows,setRows,view,setView,returning,output,busy,onOpen,onAdd,onAssign}:{
  store:SongLibrary; rows:SongMeta[]; setRows:(update:(rows:SongMeta[])=>SongMeta[])=>void;
  view:ShelfView; setView:(update:(view:ShelfView)=>ShelfView)=>void;
  /** Coming back from practice: restore the focus to the selected row. */
  returning:boolean;
  output?:SongOutput; busy:boolean;
  onOpen:(entry:Entry,passage:Passage)=>void; onAdd:()=>void; onAssign:(entry:Entry)=>void;
}) {
  const notify=useOptionalNotify();
  const list=useRef<HTMLDivElement>(null);
  const search=useRef<HTMLInputElement>(null);
  const [menu,setMenu]=useState<{id:string;at:"row"|"detail"}>();
  const [confirm,setConfirm]=useState<SongMeta>();
  const [removeError,setRemoveError]=useState("");
  const [detail,setDetail]=useState<Detail>();
  const [unit,setUnit]=useState<number>();
  const [preview,setPreview]=useState(false);
  const previewTimer=useRef<number>();
  const {counts,sorted}=useMemo(()=>shelfRows(rows,view),[rows,view]);
  const shown=view.tab==="all"?sorted:sorted.filter(r=>stateOf(r)===view.tab);
  const selected=rows.find(r=>r.id===view.selected);
  const select=useCallback((id:string|undefined)=>setView(v=>({...v,selected:id})),[setView]);

  // Coming back after a song moved to 習得済み: show it in the tab it now belongs to.
  useLayoutEffect(()=>{
    const row=rows.find(r=>r.id===view.selected);
    if(row&&view.tab!=="all"&&stateOf(row)!==view.tab) setView(v=>({...v,tab:stateOf(row)}));
    if(list.current) list.current.scrollTop=view.scroll;
    // Once, when the list is drawn again.
  },[]);
  useEffect(()=>{
    if(!returning) return;
    const row=list.current?.querySelector<HTMLElement>('[aria-current="true"]');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:"nearest"});
  },[returning]);
  // A filter that hides the chosen song moves the choice to the first one shown; nothing else changes.
  useEffect(()=>{
    if(shown.length&&!shown.some(r=>r.id===view.selected)) select(shown[0].id);
  },[shown,view.selected,select]);

  const stopPreview=useCallback(()=>{
    window.clearTimeout(previewTimer.current);
    output?.stop();
    setPreview(false);
  },[output]);
  useEffect(()=>stopPreview,[stopPreview]);

  useEffect(()=>{
    stopPreview();
    setUnit(undefined);
    if(!selected){setDetail(undefined);return;}
    let live=true;
    void (async()=>{
      const entry=await store.read(selected.id);
      if(!entry||!live) return;
      const song=assign(entry.source,entry.current.assign);
      const plan=await store.resume(song,entry.current,entry.current.guided).catch(()=>undefined);
      if(!live) return;
      const parts=hands(song,entry.current);
      setDetail({id:selected.id,entry,song,hand:handName[parts.length===2?"b":parts[0]??"r"],speed:plan?.speed??60});
    })().catch(()=>{if(live)setDetail(undefined);});
    return ()=>{live=false;};
  },[selected?.id,selected?.assign,store,stopPreview]);

  function open(row:SongMeta,from:"current"|"first"|"unit"="current") {
    if(busy||detail?.id!==row.id) return;
    stopPreview();
    const {entry,song}=detail;
    const first=Math.floor(song.notes[0].t/(2*song.m));
    const u=from==="first"?first:from==="unit"?chosen:undefined;
    onOpen(entry,u===undefined?entry.current:unitPassage(u,song));
  }
  async function listen() {
    if(preview) return stopPreview();
    if(!detail||!output) return;
    const {song,entry}=detail;
    output.stop();
    const ready=output.ready();
    setPreview(true);
    if(ready&&!await ready){setPreview(false);return;}
    const time=timeline(song,100), from=unit===undefined?entry.current.start:unit*2*song.m, start=time.ms(from);
    let last=0;
    for(const n of song.notes) {
      if(n.t<from) continue;
      const at=(time.ms(n.t)-start)/1000;
      if(at>8) break;
      output.note(n.k,Math.min(9-at,(time.ms(n.t+n.d)-time.ms(n.t))/1000),n.v,at);
      last=Math.max(last,at);
    }
    previewTimer.current=window.setTimeout(()=>setPreview(false),(last+1.5)*1000);
  }
  async function favorite(row:SongMeta) {
    const meta=await store.favorite(row.id).catch(()=>undefined);
    if(meta) setRows(rs=>rs.map(r=>r.id===meta.id?meta:r));
  }
  async function remove(row:SongMeta) {
    stopPreview();
    try {
      const removed=await store.remove(row.id);
      const at=shown.findIndex(r=>r.id===row.id);
      const next=shown[at+1]??shown[at-1];
      setRows(rs=>rs.filter(r=>r.id!==row.id));
      select(next?.id);
      setConfirm(undefined);
      notify?.({tone:"info",message:`「${row.title}」を削除しました`,durationMs:10000,action:{label:"元に戻す",onClick:()=>{
        void store.restore(removed).then(restored=>{
          if(!restored){notify?.({tone:"info",message:"同じ曲が追加済みのため、現在の記録を残しました。"});return;}
          setRows(rs=>[...rs.filter(r=>r.id!==row.id),row]);select(row.id);},
          ()=>notify?.({tone:"error",message:"元に戻せませんでした。曲はもう一度追加できます。"}));
      }}});
    } catch {
      setRemoveError("削除できませんでした。曲と記録はそのまま残っています。もう一度お試しください。");
    }
  }

  const onListKey=(e:ReactKeyboardEvent<HTMLDivElement>)=>{
    if(!(e.target instanceof HTMLElement)||!e.target.matches(".shelfRow")) return;
    const i=shown.findIndex(r=>r.id===view.selected);
    const go=(j:number)=>{
      const row=shown[Math.max(0,Math.min(shown.length-1,j))];
      if(!row) return;
      select(row.id);
      requestAnimationFrame(()=>list.current?.querySelector<HTMLElement>(`[data-song="${CSS.escape(row.id)}"]`)?.focus());
    };
    if(e.key==="ArrowDown") go(i+1);
    else if(e.key==="ArrowUp") go(i-1);
    else if(e.key==="Home") go(0);
    else if(e.key==="End") go(shown.length-1);
    else if(e.key==="Enter"&&selected) open(selected);
    else return;
    e.preventDefault();
  };
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key!=="/"||e.defaultPrevented||e.isComposing||document.querySelector("[role=dialog]")) return;
      if(e.target instanceof Element&&e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[]);

  const menuFor=(row:SongMeta,at:"row"|"detail")=>{
    const openNow=menu?.id===row.id&&menu.at===at;
    const choose=(fn:()=>void)=>()=>{setMenu(undefined);fn();};
    return <span className="shelfMenuHost">
      <button className="icon lv-tip-host" aria-label={`${row.title} のメニュー`} aria-expanded={openNow} aria-haspopup="menu"
        onClick={e=>{e.stopPropagation();select(row.id);setMenu(openNow?undefined:{id:row.id,at});}}><MoreHorizontal size={18}/><HoverTip>曲のメニュー</HoverTip></button>
      <Presence show={openNow} exitMs={120}>{presence=><div className="shelfMenu lv-motion-pop" role="menu" aria-label={`${row.title} の操作`}
        data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd} onClick={e=>e.stopPropagation()}
        ref={el=>{if(el&&presence.state==="shown"&&!el.contains(document.activeElement))el.querySelector<HTMLElement>("[role=menuitem]")?.focus({preventScroll:true});}}
        onKeyDown={e=>{
          const items=[...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)")];
          const i=items.indexOf(document.activeElement as HTMLElement);
          if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();items[(i+(e.key==="ArrowDown"?1:-1)+items.length)%items.length]?.focus();}
          if(e.key==="Escape"||e.key==="Tab"){e.preventDefault();e.stopPropagation();setMenu(undefined);}
        }}>
        <button role="menuitem" disabled={detail?.id!==row.id} onClick={choose(()=>open(row))}><Piano size={16}/>{stateOf(row)==="open"?"練習を始める":"続きから弾く"}</button>
        <button role="menuitem" onClick={choose(()=>void favorite(row))}><Heart size={16}/>{row.favorite?"お気に入りから外す":"お気に入りに追加"}</button>
        <button role="menuitem" disabled={detail?.id!==row.id} onClick={choose(()=>open(row,"first"))}><RotateCcw size={16}/>最初から弾く</button>
        <button role="menuitem" disabled={detail?.id!==row.id} onClick={choose(()=>detail&&onAssign(detail.entry))}><Headphones size={16}/>左右の割り当てを変更</button>
        <i role="separator"/>
        <button role="menuitem" data-danger="true" onClick={choose(()=>{setRemoveError("");setConfirm(row);})}><X size={16}/>曲を削除</button>
      </div>}</Presence>
    </span>;
  };
  // The menu closes like the app's other menus: a press outside it, a scroll or a resize.
  useEffect(()=>{
    if(!menu) return;
    const away=(e:Event)=>{if(!(e.target instanceof Element&&e.target.closest(".shelfMenuHost")))setMenu(undefined);};
    const close=()=>setMenu(undefined);
    document.addEventListener("pointerdown",away,true);
    window.addEventListener("resize",close);
    return ()=>{document.removeEventListener("pointerdown",away,true);window.removeEventListener("resize",close);};
  },[menu]);

  const progress=selected&&progressOf(selected);
  const state=selected&&stateOf(selected);
  const current=detail&&Math.floor(detail.entry.current.start/(2*detail.song.m));
  const units=selected?.progress[selected.assign]?.units??[];
  // 続きから: when the saved passage is already cleared, offer the next one that is not.
  const cleared=progress?.doneUnits;
  const ahead=current!==undefined&&cleared?.has(current)?units.find(u=>u>current&&!cleared.has(u))??units.find(u=>!cleared.has(u)):undefined;
  const chosen=unit??ahead??current;
  const chosenDone=chosen!==undefined&&cleared?.has(chosen);
  const primary=state==="open"?"練習を始める":chosenDone?"もう一度弾く":"続きから弾く";

  return <section className="songShelf" aria-label="練習曲の一覧">
    <div className="shelfList">
      <div className="shelfTools">
        <label className="shelfSearch"><Search size={16}/>
          <input ref={search} type="search" autoComplete="off" aria-label="曲名で検索" placeholder="曲名で検索" value={view.query}
            onChange={e=>setView(v=>({...v,query:e.target.value}))}
            onKeyDown={e=>{if(e.key==="Escape"&&view.query){e.preventDefault();setView(v=>({...v,query:""}));}}}/>
          {view.query?<button className="icon" aria-label="検索を消す" onClick={()=>{setView(v=>({...v,query:""}));search.current?.focus();}}><X size={16}/></button>:<kbd>/</kbd>}
        </label>
        <button className="outline add" disabled={busy} onClick={onAdd}><Plus size={16}/>MIDIを追加</button>
      </div>
      <div className="shelfFilters">
        <SegmentedControl label="練習の状態" size="compact" value={view.tab} onChange={tab=>setView(v=>({...v,tab}))}
          options={(Object.keys(tabNames) as ShelfTab[]).map(k=>({value:k,label:<>{tabNames[k]}<small>{counts[k]}</small></>}))}/>
        <span className="shelfOrder">
          <button className="icon lv-tip-host" aria-label="お気に入りだけ表示" aria-pressed={view.favorite} onClick={()=>setView(v=>({...v,favorite:!v.favorite}))}>
            <Heart size={17}/><HoverTip>お気に入りだけ表示</HoverTip></button>
          <Select className="lv-input" aria-label="並び順" value={view.sort} onChange={e=>setView(v=>({...v,sort:e.target.value as ShelfSort}))}>
            {(Object.keys(sortNames) as ShelfSort[]).map(k=><option key={k} value={k}>{sortNames[k]}</option>)}
          </Select>
        </span>
      </div>
      <div className="shelfHead" aria-hidden="true"><span>曲名</span><span>練習の進み具合</span><span className="last">前回の練習</span><span/></div>
      <div className="shelfRows" ref={list} role="list" aria-label="曲" onKeyDown={onListKey}
        onScroll={e=>{const top=e.currentTarget.scrollTop;setView(v=>v.scroll===top?v:{...v,scroll:top});}}>
        {shown.map(row=>{
          const p=progressOf(row), s=stateOf(row), mine=row.id===view.selected;
          return <div role="listitem" key={row.id} className="shelfItem" data-selected={mine}>
            <button className="shelfRow" data-song={row.id} aria-current={mine?"true":undefined} tabIndex={mine?0:-1}
              onClick={()=>select(row.id)} onDoubleClick={()=>open(row)}>
              <Cover id={row.id} art={row.art}/>
              <span className="who"><b>{row.title}</b>{row.favorite&&<Heart className="fav" size={13} aria-label="お気に入り"/>}<small>{meterLine(row)}</small></span>
              <span className="state" data-state={s}>{s==="mastered"?<><BadgeCheck size={20}/>習得済み</>:s==="open"?"未着手":
                <><b>{p.done} / {p.total} 区間</b>{p.total<=24?<span className="ticks" aria-hidden="true">
                  {Array.from({length:p.total},(_,i)=><i key={i} data-done={i<p.done}/>)}</span>:
                  <span className="meter" aria-hidden="true"><i style={{width:`${p.done/p.total*100}%`}}/></span>}</>}</span>
              <span className="last">{dayLabel(row.played,Date.now())}</span>
            </button>
            {menuFor(row,"row")}
          </div>;
        })}
        {rows.length>0&&!shown.length&&<div className="shelfNone"><b>該当する曲はありません</b><p>別の条件で探してみてください。</p>
          <button className="outline" onClick={()=>setView(v=>({...v,query:"",favorite:false,tab:"all"}))}>絞り込みを解除</button></div>}
      </div>
      <footer className="shelfFoot">{shown.length===rows.length?`${rows.length} 曲`:`${shown.length} 曲 / 全 ${rows.length} 曲`}</footer>
    </div>
    <aside className="shelfDetail" aria-label="選んだ曲">
      {selected?<>
        <div className="detailTop">
          {state==="mastered"?<span className="badge"><BadgeCheck size={18}/>習得済み</span>:<span className="dim">前回の練習<b className="gap">{dayLabel(selected.played,Date.now())}</b></span>}
          <span className="detailOps">
            <button className="icon lv-tip-host" aria-label="お気に入り" aria-pressed={Boolean(selected.favorite)} onClick={()=>void favorite(selected)}><Heart size={18}/><HoverTip>お気に入り</HoverTip></button>
            {menuFor(selected,"detail")}
          </span>
        </div>
        <div className="art" data-playing={preview}><Cover id={selected.id} art={selected.art}/></div>
        <div className="detailText">
          <small className="kicker">SONG PRACTICE</small>
          <h2>{selected.title}</h2>
          <p className="dim">{meterLine(selected)}</p>
        </div>
        <div className="sect">
          <div className="spread"><h3>練習区間</h3>{progress&&<span>{progress.done} / {progress.total} 区間クリア</span>}</div>
          {detail?.id===selected.id&&<div className="segments" role="group" aria-label="練習する区間">
            {units.map(u=>{
              const notes=detail.song.notes.filter(n=>Math.floor(n.t/(2*detail.song.m))===u);
              const low=Math.min(...notes.map(n=>n.k)), high=Math.max(...notes.map(n=>n.k),low+12), span=2*detail.song.m;
              const p=unitPassage(u,detail.song);
              return <button key={u} className="seg" aria-label={`${bars(p,detail.song.m)}${progress?.doneUnits.has(u)?" クリア済み":""}`}
                aria-pressed={u===chosen} data-done={progress?.doneUnits.has(u)} onClick={()=>setUnit(u)}>
                <svg viewBox="0 0 40 24" preserveAspectRatio="none" aria-hidden="true">{notes.slice(0,48).map((n,i)=>
                  <rect key={i} x={(n.t-u*span)/span*40} y={21-(n.k-low)/(high-low)*18} width={Math.max(1.2,n.d/span*40)} height="1.6"/>)}</svg>
              </button>;
            })}
          </div>}
          {detail?.id===selected.id&&chosen!==undefined&&<div className="where"><b>{chosen===current?bars(detail.entry.current,detail.song.m):bars(unitPassage(chosen,detail.song),detail.song.m)}</b>
            <span>{detail.hand}<b className="gap">{detail.speed}%</b></span></div>}
        </div>
        <div className="actions">
          <button className="outline primary" disabled={busy||detail?.id!==selected.id} onClick={()=>open(selected,chosen===current?"current":"unit")}>
            <Piano size={18}/>{primary}<kbd>Enter</kbd></button>
          <div className="pair">
            <button className="outline" disabled={detail?.id!==selected.id} onClick={()=>void listen()}>{preview?<Square size={16}/>:<Headphones size={16}/>}{preview?"停止":"曲を試聴"}</button>
            <button className="outline" disabled={busy||detail?.id!==selected.id} onClick={()=>open(selected,"first")}><RotateCcw size={16}/>最初から弾く</button>
          </div>
        </div>
      </>:<p className="dim shelfPick">曲を選ぶと、練習した区間がここに表示されます。</p>}
    </aside>
    <ConfirmDialog open={confirm!==undefined} tone="danger" title="この曲を削除しますか？"
      detail={confirm&&<span className="hd-song shelfConfirm"><Cover id={confirm.id} art={confirm.art}/><span><b>{confirm.title}</b><small>{meterLine(confirm)}</small></span></span>}
      description={confirm?`「${confirm.title}」の練習記録${stateOf(confirm)==="mastered"?"と習得済みバッジ":""}も削除します。元のMIDIファイルは残ります。`:""}
      errorMessage={removeError||undefined} confirmLabel="削除する" cancelLabel="キャンセル"
      onConfirm={()=>confirm&&void remove(confirm)} onCancel={()=>setConfirm(undefined)}/>
  </section>;
}
