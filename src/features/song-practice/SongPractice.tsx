import { DropSleeve, useDropTask } from "../../components/sleeves/DropSleeve";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { FileMusic, FolderOpen } from "lucide-react";
import { playbackController } from "../../audio/playbackController";
import { useMetronome } from "../../components/MetronomeProvider";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { useScreenMenu } from "../../components/AppShell";
import { useAnyModalOpen } from "../../components/Modal";
import { Presence } from "../../components/motion/Presence";
import { useOptionalNotify } from "../../components/notifications";
import { Folio, FingerGuide } from "./Engraving";
import { suggestFingerings } from "./fingering";
import { Keyboard,keys } from "./Keyboard";
import { Assign,Cover,Dialog,Options,RangeMenu,Results,Strip,Transport,type Panel } from "./Panels";
import { SongOutput } from "./output";
import { observeKeyboard } from "./input";
import { useSongMidiDrop } from "./useSongMidiDrop";
import {
  assign,loadFiles,openLibrary,startAt,suggest,
  type Assignment,type Award,type Entry,type SongLibrary,type Source,
} from "./library";
import type { SongMeta } from "./progress";
import { hands,type Passage } from "./score";
import { Session,recordKey } from "./Session";
import { Shelf,initialShelfView,type ShelfView } from "./Shelf";
import "./song.css";

const audioError="音源を開けませんでした。音色を選び直すか、もう一度開始してください。";
const saveError="練習記録を保存できませんでした。空き容量とアプリの保存設定を確認してください。";
const readError="保存済みの曲か記録を開けませんでした。元のデータは変更していません。";
// A window on its way out no longer owns the keys. With `closing`, this screen's own window is already gone in
// state and only waits for its leaving motion (one commit before it is marked), so it does not pause the new lap.
const blocked=(closing=false)=>[...document.querySelectorAll('[role=dialog]:not([data-presence=exit]),[role=menu],[data-testid=live-midi-web-preview]')]
  .some(el=>!(closing&&el.closest(".songOverlay")));

const fingerPreference="loop-vault:song-practice:show-fingers:v1";

/** `n` changes on every arrival: the top menu (or the same menu again) opens the list, Home's 「続ける」 the song. */

export default function SongPractice({liveMidiOpen,entry=0}:{liveMidiOpen:boolean;entry?:number}) {
 const [,refresh]=useReducer(n=>n+1,0);
 const {sound}=usePreviewSound();
 const metro=useMetronome();
 const modal=useAnyModalOpen();
 const notify=useOptionalNotify();
 const [panel,setPanel]=useState<Panel>();
 const [zoom,setZoom]=useState(false);
 const [error,setError]=useState("");
 const [warn,setWarn]=useState("");
 const [rows,setRows]=useState<SongMeta[]>();
 const [shelf,setShelf]=useState<ShelfView>(initialShelfView);
 const [returning,setReturning]=useState(false);
 const [award,setAward]=useState<Award>();
 const [pending,setPending]=useState<{source:Source;assignment:Assignment}>();
 const [active,setActive]=useState<{s:Session;entry:Entry}>();
 const [database,setDatabase]=useState<SongLibrary>();
 const [changing,setChanging]=useState(false);
 const db=useRef<SongLibrary>();
 const ticket=useRef(0);
 const pendingPlay=useRef<number>();
 const file=useRef<HTMLInputElement>(null);
 const output=useRef<SongOutput>();
 const s=active?.s;
 useScreenMenu(!s);
 const [showFingers,setShowFingers]=useState(()=>{
   try { return localStorage.getItem(fingerPreference)!=="off"; }
   catch { return true; }
 });
 const song=s?.song;
 const fingers=useMemo(()=>song && suggestFingerings(song),[song]);
 function toggleFingers(show:boolean) {
   setShowFingers(show);
   try { localStorage.setItem(fingerPreference,show?"on":"off"); }
   catch { /* Retain the current choice in memory. */ }
 }
 const dialog=panel??(s?.run==="result"?"result":undefined);

 useLayoutEffect(()=>{
   playbackController.stop();
   return ()=>{ticket.current++;db.current?.close();db.current=undefined;};
 },[]);
 useLayoutEffect(()=>{
   const player=new SongOutput(sound,()=>setWarn(audioError),()=>setWarn(w=>w===audioError?"":w));
   output.current=player;
   return ()=>{player.stop();};
 },[sound]);
 useLayoutEffect(()=>{
   if(s&&output.current) {
     if(s.output!==output.current&&s.live) s.pause(performance.now());
     s.output=output.current;
     s.metro=metro.enabled;
   }
 },[s,sound,metro.enabled]);

 const reloadRows=useCallback(async()=>{
   const store=db.current;
   if(!store) return;
   const {rows:found,missing}=await store.shelf();
   setRows(found);
   // Songs saved before the list existed get their row once, one at a time, after the list is drawn.
   for(const item of missing) {
     const meta=await store.describe(item.id).catch(()=>undefined);
     if(meta&&db.current===store) setRows(rs=>[...(rs??[]).filter(r=>r.id!==meta.id),meta]);
   }
 },[]);
 useEffect(()=>{
   let cancelled=false;
   void openLibrary(()=>{
     if(cancelled) return;
     db.current=undefined;
     setDatabase(undefined);
     setWarn("曲の保存先との接続が切れました。アプリを開き直してください。");
   }).then(async store=>{
     if(cancelled){store.close();return;}
     db.current=store;
     const last=await store.activeId();
     if(cancelled) return;
     setShelf(v=>({...v,selected:v.selected??last}));
     setDatabase(store);
     await reloadRows();
   }).catch(()=>{if(!cancelled){setWarn(readError); setDatabase(db.current); setRows(r=>r??[]);}});
   return ()=>{cancelled=true;};
 },[reloadRows]);

 // Arrivals: the menu (also pressed again during practice) and the header name open the list.
 const arrival=useRef<number>();
 useEffect(()=>{
   if(!database||arrival.current===entry) return;
   const first=arrival.current===undefined;
   arrival.current=entry;
   if(!first) back();
   // Runs once per arrival.
 },[database,entry]);

 async function activate(entry:Entry,start?:"join"|"next") {
   const store=db.current;
   if(!store||!output.current||changing) return;
   const id=++ticket.current;
   setChanging(true);
   const {current,source}=entry;
   try {
     // Reuse the assigned notes when only the practice range or mode changes.
     const song=active && active.entry.source===source && active.entry.current.assign===current.assign
       ? active.s.song : assign(source,current.assign);
     const key=recordKey(song,current,current.guided);
     const plan=await store.resume(song,current,current.guided);
     if(id!==ticket.current) return;
     let finished=plan.finished;
     const session=new Session(song,current,current.guided,plan,output.current,updated=>{
       const cleared=updated.finished&&!finished&&current.guided;
       finished=updated.finished;
       void store.save(entry,key,updated,cleared?song:undefined).then(a=>{
         if(a&&id===ticket.current){setAward(a);void reloadRows();}
       },()=>setWarn(saveError));
     });
     if(start){
       const i=start==="join"&&session.parts.length===2?session.steps.findIndex(x=>x.part==="b"):0;
       session.index=i;
       Object.assign(session.plan,{at:session.step.id,paper:false,finished:false,series:0,previous:[],pending:undefined});
     }
     await store.save(entry,key,session.plan);
     if(id!==ticket.current) return;
     s?.dispose();
     if(start) pendingPlay.current=session.index;
     setActive({entry,s:session});
     setShelf(v=>({...v,selected:source.id}));
     setAward(undefined);
     setError(""); setPending(undefined);setPanel(undefined);
   } catch { if(id===ticket.current)setError("曲または練習記録を開けませんでした。保存領域を確認してください。"); }
   finally {if(id===ticket.current)setChanging(false);}
 }
 /** Back to the list from anywhere in practice: sound, judging and any late open stop here. */
 function back() {
   ticket.current++;
   pendingPlay.current=undefined;
   s?.dispose();
   output.current?.stop();
   setActive(undefined);
   setPanel(undefined);setPending(undefined);setError("");setAward(undefined);setChanging(false);
   if(active) setShelf(v=>({...v,selected:active.entry.source.id}));
   setReturning(Boolean(active));
   void reloadRows();
 }
 async function read(files:File[] | string[]){
   if(!files.length||changing) return;
   const id=++ticket.current;
   if(s?.live) s.pause(performance.now());
   setError("");
   try{
     const source=await loadFiles(files);
     if(!source||id!==ticket.current) return;
     const saved=await db.current?.read(source.id);
     if(id!==ticket.current)return;
     if(saved&&!s) {
       // The same file (by content) is already on the list: choose it rather than adding it twice.
       setShelf(v=>({...v,selected:source.id,tab:"all",query:"",favorite:false}));
       notify?.({tone:"info",message:`「${saved.source.title}」はすでに一覧にあります`});
       return;
     }
     setPending({source,assignment:saved?.current.assign??suggest(source)});
     setPanel("assign");
   }catch(e){
     if(id===ticket.current)setError(e instanceof Error&&/^[^\n]*[ぁ-ん]/u.test(e.message)?e.message:"MIDIを開けませんでした。別のファイルを選んでください。");
   }
 }
 async function submit(assignment:Assignment){
   const store=db.current;
   if(!pending||changing||!store) return;
   const {source}=pending;
   const song=assign(source,assignment);
   const id=++ticket.current;
   try {
     const saved=await store.read(source.id);
     if(id!==ticket.current)return;
     const old=saved?.current;
     const p=old&&hands(song,old).length?old:startAt(song);
     const entry={source,current:{start:p.start,end:p.end,land:p.land,id:source.id,assign:assignment,guided:old?.guided??true}};
     await store.register(entry,song);
     if(id!==ticket.current)return;
     if(s){ output.current?.stop(); await activate(entry); return; }
     // Added from the list: it stays 未着手 and only becomes the chosen row.
     setPanel(undefined);setPending(undefined);
     setShelf(v=>({...v,selected:source.id,tab:"all",query:"",favorite:false}));
     await reloadRows();
   }catch{ if(id===ticket.current)setError(readError); }
 }
 function select(p:Passage,guided:boolean,start?:"join"|"next"){
   if(!active) return;
   if(s?.live)s.pause(performance.now());
   output.current?.unlock();
   void activate({current:{...active.entry.current,start:p.start,end:p.end,land:p.land,guided},source:active.entry.source},start);
 }
 function close(){
   if(changing)return;
   ticket.current++;
   output.current?.stop();
   if(s?.run==="result")s.stop();
   setPanel(undefined);setPending(undefined);setError("");refresh();
 }
 function open(next:Panel){
   if(s?.live)s.pause(performance.now());
   setError("");setPanel(next);
 }
 const act=useCallback((fn:()=>void)=>{
   output.current?.unlock();
   fn();
   refresh();
 },[]);
 const keyEvent=useCallback((k:number,down:boolean)=>{
   if(!s||down===s.pcKeys.has(k))return;
   if(down) s.down(k,performance.now(),true);
   else s.pcKeys.delete(k);
   output.current?.key(k,down);
   refresh();
 },[s]);

 useEffect(()=>{
   if(!s)return;
   if(pendingPlay.current!==undefined){
     s.select(pendingPlay.current,performance.now(),true);
     pendingPlay.current=undefined;
   }
   let id=0,last="",played=false;
   const frame=()=>{
     const now=performance.now();
     s.tick(now);
     if(!played&&s.run==="practice"){played=true;void db.current?.played(s.song.id).catch(()=>undefined);}
     const step=[s.run,s.index,s.cursor,s.waiting,s.revision,s.peek].join("/");
     if(step!==last){last=step;refresh();}
     id=requestAnimationFrame(frame);
   };
   id=requestAnimationFrame(frame);
   const remove=observeKeyboard(s,blocked,refresh);
   const keydown=(e:KeyboardEvent)=>{
     if(e.defaultPrevented||e.repeat||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||blocked())return;
     const target=e.target;
     if(target instanceof Element && target.closest("input,select,textarea,button,[contenteditable=true],[role=radio]"))return;
     const key=e.key.toLowerCase(),now=performance.now();
     if(key===" "){act(()=>s.toggle(now));}
     else if(key==="p"){act(()=>s.paper());}
     else if(key==="l"&&(!s.busy||s.demo))act(()=>s.demo?s.stop():s.begin(now,"listen"));
     else if(key==="r")act(()=>{const was=s.live; s.stop(); if(was)s.begin(now);});
     else if(key==="escape")act(()=>{
       if(s.plan.paper)s.paper();
       else if(s.peek!==undefined){s.peek=undefined;s.output.stop();}
       else if(s.live)s.pause(now);
       else if(s.busy)s.stop();
     });
     else if(key==="arrowright"&&s.run!=="preparing"&&s.busy&&s.guided&&s.active!=="listen"&&s.active!=="sample")act(()=>s.skip(now));
     else if(!s.live&&(key==="arrowleft"||key==="arrowright"))act(()=>s.inspect(s.cursor+(key==="arrowleft"?-1:1)));
     else if(Object.hasOwnProperty.call(keys,key))keyEvent(keys[key],true);
     else return;
     e.preventDefault();
   };
   const up=(e:KeyboardEvent)=>{const key=e.key.toLowerCase();if(keys[key])keyEvent(keys[key],false);};
   const blur=()=>{if(s.live)s.pause(performance.now());else{s.output.stop();s.held.clear();s.pcKeys.clear();}refresh();};
   window.addEventListener("keydown",keydown);
   window.addEventListener("keyup",up);
   window.addEventListener("blur",blur);
   return ()=>{
     cancelAnimationFrame(id);remove();s.dispose();
     window.removeEventListener("keydown",keydown);window.removeEventListener("keyup",up);window.removeEventListener("blur",blur);
   };
 },[s,keyEvent,act]);
 useEffect(()=>{if(s?.live&&(liveMidiOpen||(modal&&blocked(!dialog)))){s.pause(performance.now());refresh();}},[liveMidiOpen,modal,s,dialog]);

 const actions=s&&{s,act,open,select,back};
 const openFile=()=>file.current?.click();
 const { task, pack } = useDropTask();
 const dragging=useSongMidiDrop(Boolean(database)&&!changing&&!liveMidiOpen&&!dialog&&!modal&&!task.busy,files=>pack(read(files)));
 let body:ReactNode;
 if(dialog==="assign"&&pending) body=<Assign source={pending.source} assignment={pending.assignment} output={output.current} submit={a=>void submit(a)}/>;
 else if(actions&&dialog==="range") body=<RangeMenu {...actions}/>;
 else if(actions&&dialog==="result") body=<Results {...actions} award={s.guided&&s.plan.finished?award:undefined}/>;
 else if(s&&(dialog==="speed"||dialog==="options")) body=<Options s={s} act={act} panel={dialog} close={close} showFingers={showFingers} onFingers={toggleFingers}/>;
 else if(dialog==="help") body=<div className="helpKeys">
   {Object.entries({Space:"開始・一時停止・再開",L:"お手本の試聴",P:"楽譜の開閉",R:"区間の先頭", "← →":"停止時は1拍移動。練習中は→で次へ", "A S D F G H J K":"ド レ ミ ファ ソ ラ シ ド", "Z X C V B N M ,":"1オクターブ下",Esc:"メニューを閉じる・試聴から戻る"}).map(([k,t])=><div key={k}><kbd>{k}</kbd>{t}</div>)}
   <p>音取りでは、和音を1音ずつ探せます。拍に合わせるときは、同じ時刻の音は一緒に弾きます。</p>
 </div>;
 // The window keeps its last face while it leaves, like the app's other windows.
 const shown=useRef<{panel:Panel;body:ReactNode;error:string}>();
 if(dialog) shown.current={panel:dialog,body,error};
 return <div className={"hd-song "+(s?"stage":rows?.length?"shelf":"empty")} data-guided={s?.guided} data-paper={s?.plan.paper} data-zoom={zoom}
   data-run={s?.run} data-step={s?.step.id} data-waiting={s?.waiting} data-gate={s?.gate} data-beat={s?.cursor} data-series={s?.plan.series}
   onClick={e=>{
     if(e.detail&&e.target instanceof Element&&e.target.closest(".transport button,.routeStep,.folioToggle,.pageTurn button"))document.getElementById("main-content")?.focus({preventScroll:true});
   }}>
   <input type="file" accept=".mid,.midi" multiple ref={file} hidden aria-label="曲のMIDIファイル" onChange={e=>{void read(Array.from(e.target.files??[]));e.target.value="";}}/>
   {s&&actions?<><Strip {...actions} zoom={zoom} toggleZoom={()=>setZoom(!zoom)} art={rows?.find(r=>r.id===s.song.id)?.art}/>
     <FingerGuide.Provider value={showFingers?fingers:undefined}>
       <Keyboard s={s} zoom={zoom} refresh={refresh} keyEvent={keyEvent}/>
       <Folio s={s} act={act}/>
     </FingerGuide.Provider>
     <Transport {...actions}/>
   </>:database&&rows?.length?<Shelf store={database} rows={rows} setRows={update=>setRows(rs=>update(rs??[]))} view={shelf} setView={setShelf}
     returning={returning} output={output.current} busy={changing} onAdd={openFile}
     onOpen={(entry,p)=>{output.current?.unlock();void activate({source:entry.source,current:{...entry.current,start:p.start,end:p.end,land:p.land}});}}
     onAssign={entry=>{setPending({source:entry.source,assignment:entry.current.assign});open("assign");}}/>
   :rows&&<section className="songWelcome">
     <Cover/>
     <div><h2>好きな曲の一節から</h2><p>お手本を聴いて、片手から両手へ。最後は楽譜だけで。</p>
       <button className="drop" disabled={!database||changing} onClick={openFile}><FileMusic size={20}/><span><b>MIDIを開く</b><small>MIDIファイルをここにドロップ</small></span><FolderOpen size={20}/></button>
     </div>
   </section>}
   <DropSleeve scene={s?"song":rows?.length?"library":"empty"} over={dragging} task={task}/>
   <Presence show={Boolean(dialog)} exitMs={120}>{presence=>shown.current&&<Dialog panel={shown.current.panel} close={close} presence={presence}>
     {shown.current.body}
     {shown.current.error&&<p role="alert" className="error">{shown.current.error}</p>}
   </Dialog>}</Presence>
   {(warn||(!dialog&&error))&&<div className="toast" role="alert">{warn||error}</div>}
 </div>;
}
