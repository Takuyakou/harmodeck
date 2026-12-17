import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { FileMusic, FolderOpen, Music2 } from "lucide-react";
import { playbackController } from "../../audio/playbackController";
import { useMetronome } from "../../components/MetronomeProvider";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { useAnyModalOpen } from "../../components/Modal";
import { Folio, FingerGuide } from "./Engraving";
import { suggestFingerings } from "./fingering";
import { Keyboard,keys } from "./Keyboard";
import { Assign,Cover,Dialog,Options,RangeMenu,Results,Strip,Transport,type Panel } from "./Panels";
import { SongOutput } from "./output";
import { observeKeyboard } from "./input";
import { useSongMidiDrop } from "./useSongMidiDrop";
import {
  assign,loadFiles,openLibrary,startAt,suggest,
  type Assignment,type Entry,type SongLibrary,type Source,
} from "./library";
import { hands,type Passage } from "./score";
import { Session,recordKey } from "./Session";
import "./song.css";

const audioError="音源を開けませんでした。音色を選び直すか、もう一度開始してください。";
const saveError="練習記録を保存できませんでした。空き容量とアプリの保存設定を確認してください。";
const readError="保存済みの曲か記録を開けませんでした。元のデータは変更していません。";
const blocked=()=>Boolean(document.querySelector('[role=dialog],[role=menu],[data-testid=live-midi-web-preview]'));

const fingerPreference="loop-vault:song-practice:show-fingers:v1";

export default function SongPractice({liveMidiOpen}:{liveMidiOpen:boolean}) {
 const [,refresh]=useReducer(n=>n+1,0);
 const {sound}=usePreviewSound();
 const metro=useMetronome();
 const modal=useAnyModalOpen();
 const [panel,setPanel]=useState<Panel>();
 const [zoom,setZoom]=useState(false);
 const [error,setError]=useState("");
 const [warn,setWarn]=useState("");
 const [list,setList]=useState<{title:string;id:string}[]>([]);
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
 useEffect(()=>{
   let cancelled=false;
   void openLibrary().then(async store=>{
     if(cancelled){store.close();return;}
     db.current=store;
     setList(await store.list());
     const latest=await store.read();
     if(cancelled) return;
     setDatabase(store);
     if(latest) await activate(latest);
   }).catch(()=>{if(!cancelled){setWarn(readError); setDatabase(db.current);}});
   return ()=>{cancelled=true;};
 },[]);

 async function activate(entry:Entry, register=false,start?:"join"|"next") {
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
     const session=new Session(song,current,current.guided,plan,output.current,
       updated=>{void store.save(entry,key,updated).catch(()=>setWarn(saveError));});
     if(start){
       const i=start==="join"&&session.parts.length===2?session.steps.findIndex(x=>x.part==="b"):0;
       session.index=i;
       Object.assign(session.plan,{at:session.step.id,paper:false,finished:false,series:0,previous:[],pending:undefined});
     }
     await store.save(entry,key,session.plan,register);
     if(id!==ticket.current) return;
     s?.dispose();
     if(register) setList(prev=>[...prev.filter(x=>x.id!==source.id),{title:source.title,id:source.id}]);
     if(start) pendingPlay.current=session.index;
     setActive({entry,s:session});
     setError(""); setPending(undefined);setPanel(undefined);
   } catch { if(id===ticket.current)setError("曲または練習記録を開けませんでした。保存領域を確認してください。"); }
   finally {if(id===ticket.current)setChanging(false);}
 }
 async function read(files:File[] | string[]){
   if(!files.length||changing) return;
   const id=++ticket.current;
   if(s?.live) s.pause(performance.now());
   setPanel("songs");setError("");
   try{
     const source=await loadFiles(files);
     if(!source||id!==ticket.current) return;
     const saved=await db.current?.read(source.id);
     if(id!==ticket.current)return;
     setPending({source,assignment:saved?.current.assign??suggest(source)});
     setPanel("assign");
   }catch(e){
     if(id===ticket.current)setError(e instanceof Error&&/^[^\n]*[ぁ-ん]/u.test(e.message)?e.message:"MIDIを開けませんでした。別のファイルを選んでください。");
   }
 }
 async function submit(assignment:Assignment){
   if(!pending||changing) return;
   const {source}=pending;
   const song=assign(source,assignment);
   const id=++ticket.current;
   try {
     const saved=await db.current?.read(source.id);
     if(id!==ticket.current)return;
     const old=saved?.current;
     const p=old&&hands(song,old).length?old:startAt(song);
     output.current?.stop();
     await activate({source,current:{start:p.start,end:p.end,land:p.land,id:source.id,assign:assignment,guided:old?.guided??true}},true);
   }catch{ setError(readError); }
 }
 function select(p:Passage,guided:boolean,start?:"join"|"next"){
   if(!active) return;
   if(s?.live)s.pause(performance.now());
   output.current?.unlock();
   void activate({current:{...active.entry.current,start:p.start,end:p.end,land:p.land,guided},source:active.entry.source},false,start);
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
   let id=0,last="";
   const frame=()=>{
     const now=performance.now();
     s.tick(now);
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
 useEffect(()=>{if(s?.live&&(liveMidiOpen||(modal&&blocked()))){s.pause(performance.now());refresh();}},[liveMidiOpen,modal,s]);

 const actions=s&&{s,act,open,select};
 const openFile=()=>file.current?.click();
 const dragging=useSongMidiDrop(Boolean(database)&&!changing&&!liveMidiOpen&&
   (dialog==="songs"||(!dialog&&!modal)),read);
 const songs=<>
   <button className="drop" disabled={!database||changing} onClick={openFile}><FileMusic size={20}/><span><b>MIDIを開く</b><small>MIDIファイルをここにドロップ</small></span><FolderOpen size={20}/></button>
   {active&&<button className="outline apply" onClick={()=>{setPending({source:active.entry.source,assignment:active.entry.current.assign});open("assign");}}>左右の割り当てを変更</button>}
   {list.map(item=><button key={item.id} className="track" onClick={async()=>{
     const id=++ticket.current;
     try{const entry=await database?.read(item.id);if(entry&&id===ticket.current)await activate(entry);}catch{setError(readError);}
   }}><Music2 size={16}/><b>{item.title}</b></button>)}
 </>;
 return <div className={"hd-song "+(s?"stage":"empty")} data-guided={s?.guided} data-paper={s?.plan.paper} data-zoom={zoom}
   data-run={s?.run} data-step={s?.step.id} data-waiting={s?.waiting} data-gate={s?.gate} data-beat={s?.cursor} data-series={s?.plan.series}
   onClick={e=>{
     if(e.detail&&e.target instanceof Element&&e.target.closest(".transport button,.routeStep,.folioToggle,.pageTurn button"))document.getElementById("main-content")?.focus({preventScroll:true});
   }}>
   <input type="file" accept=".mid,.midi" multiple ref={file} hidden aria-label="曲のMIDIファイル" onChange={e=>{void read(Array.from(e.target.files??[]));e.target.value="";}}/>
   {s&&actions?<><Strip {...actions} zoom={zoom} toggleZoom={()=>setZoom(!zoom)}/>
     <FingerGuide.Provider value={showFingers?fingers:undefined}>
       <Keyboard s={s} zoom={zoom} refresh={refresh} keyEvent={keyEvent}/>
       <Folio s={s} act={act}/>
     </FingerGuide.Provider>
     <Transport {...actions}/>
   </>:<section className="songWelcome">
     <Cover/>
     <div><h2>好きな曲の一節から</h2><p>お手本を聴いて、片手から両手へ。最後は楽譜だけで。</p>{songs}</div>
   </section>}
   {dragging&&!dialog&&<div className="songDropCue" role="status"><FileMusic size={24}/>ここにドロップして曲を開く</div>}
   {dialog&&<Dialog panel={dialog} close={close}>
     {dragging&&<div className="songDropCue" role="status"><FileMusic size={24}/>ここにドロップして曲を開く</div>}
     {dialog==="songs"&&songs}
     {dialog==="assign"&&pending&&<Assign source={pending.source} assignment={pending.assignment} output={output.current} submit={a=>void submit(a)}/>}
     {actions&&dialog==="range"&&<RangeMenu {...actions}/>}
     {actions&&dialog==="result"&&<Results {...actions}/>}
     {s&&(dialog==="speed"||dialog==="options")&&<Options s={s} act={act} panel={dialog} close={close} showFingers={showFingers} onFingers={toggleFingers}/>}
     {dialog==="help"&&<div className="helpKeys">
       {Object.entries({Space:"開始・一時停止・再開",L:"お手本の試聴",P:"楽譜の開閉",R:"区間の先頭", "← →":"停止時は1拍移動。練習中は→で次へ", "A S D F G H J K":"ド レ ミ ファ ソ ラ シ ド", "Z X C V B N M ,":"1オクターブ下",Esc:"メニューを閉じる・試聴から戻る"}).map(([k,t])=><div key={k}><kbd>{k}</kbd>{t}</div>)}
       <p>音取りでは、和音を1音ずつ探せます。拍に合わせるときは、同じ時刻の音は一緒に弾きます。</p>
     </div>}
     {error&&<p role="alert" className="error">{error}</p>}
   </Dialog>}
   {(warn||(!dialog&&error))&&<div className="toast" role="alert">{warn||error}</div>}
 </div>;
}
