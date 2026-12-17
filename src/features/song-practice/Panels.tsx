import { useState, type ReactNode } from "react";

import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Headphones, Link2, Maximize, Minimize, Pause, Play, Repeat, RotateCcw, Settings2, SkipForward, Square, X } from "lucide-react";
import { Modal } from "../../components/Modal";
import { SegmentedControl } from "../../components/ui/controls";
import { HoverTip } from "../../components/ui/HoverTip";
import { TruncText } from "../../components/ui/TruncText";
import { name, seq, syll } from "./Engraving";
import { assign, type Assignment, type Source } from "./library";
import { adjacent, type Session } from "./Session";
import { clamp, handName, hands, labels, modeName, timeline, type Passage, type Hand } from "./score";
import type { SongOutput } from "./output";

export type Panel="songs"|"assign"|"range"|"speed"|"help"|"result"|"options";
const titles={songs:"曲を選ぶ",assign:"パートを割り当てる",range:"練習する区間",speed:"速さと目標",help:"操作方法",result:"練習の結果",options:"練習の設定"};
export function Dialog({panel,close,children}:{panel:Panel;close:()=>void;children:ReactNode}) {
  return <Modal ariaLabel={titles[panel]} onClose={close} unstyled layerClassName="hd-song songOverlay"
    panelClassName={"panel "+(panel==="result"?"end":panel)}>
    <div className="panelhead"><h3>{titles[panel]}</h3><button className="icon" aria-label="閉じる" onClick={close}><X size={16}/></button></div>
    {children}
  </Modal>;
}
function Choice<K extends string>({label,value,items,on,disabled}:{
  label:string; value:K; items:Record<K,string>; on:(k:K)=>void; disabled?:(k:K)=>boolean;
}){
  return <SegmentedControl label={label} size="compact" value={value} onChange={on}
    options={(Object.keys(items) as K[]).map(key=>({value:key,label:items[key],disabled:disabled?.(key)}))}/>;
}
function CheckButton({label,value,on,disabled}:{label:string;value:boolean;on:()=>void;disabled?:boolean}) {
  return <button className="backing" disabled={disabled} aria-pressed={value} onClick={on}>
    <span className="box"><Check size={16}/></span>{label}
  </button>;
}
function RangeLabel({p,m}:{p:Passage;m:number}) {
  const a=Math.floor(p.start/m)+1,b=Math.ceil(p.end/m);
  if(p.start%m||p.end%m) return <>{a}小節{1+p.start%m}拍〜{b}小節{p.end%m||m}拍まで</>;
  return <>{a===b?a:a+" – "+b} 小節</>;
}
export function Assign({source,assignment,output,submit}:{source:Source;assignment:Assignment;output?:SongOutput;submit:(a:Assignment)=>void}) {
  const [value,set]=useState(assignment);
  const preview=async(i:number)=>{
    output?.stop();
    const ready=output?.ready();
    if(ready && !await ready)return;
    const track=source.tracks[i],time=timeline(source,100),start=time.ms(track.notes[0].t);
    for(const n of track.notes.slice(0,36)){
      const at=time.ms(n.t), offset=(at-start)/1000;
      if(offset>3) break;
      output?.note(n.k,Math.min(4-offset,(time.ms(n.t+n.d)-at)/1000),n.v,offset);
    }
  };
  const song=value.roles.some(r=>r!=="off")?assign(source,value):null;
  return <>
    <b>{source.title}</b>
    <p>{source.m}/{source.denominator} 拍子 ・ {source.bars}小節 ・ {source.tempos.length>1?"テンポ変化あり":Math.round(source.tempos[0].bpm)+" BPM"}</p>
    {source.tracks.map((track,i)=><div className="trackLine" key={i}>
      <button className="icon lv-tip-host" aria-label={track.label+"を試聴"} onClick={()=>preview(i)}><Headphones size={16}/><HoverTip start>試聴</HoverTip></button>
      <span>{track.label}</span>
      <Choice label={track.label} value={value.roles[i]} items={{r:"右手",l:"左手",split:"分割",off:"使わない"}}
        on={role=>set({...value,roles:value.roles.map((x,j)=>i===j?role:x)})}/>
    </div>)}
    {value.roles.includes("split")&&<label className="field">右手の最低音 {name(value.split)}
      <input type="range" min="21" max="108" value={value.split} onChange={e=>set({...value,split:Number(e.target.value)})}/>
    </label>}
    <p>{song?hands(song,{start:0,end:song.m*song.bars,land:false}).map(h=>handName[h]).join("・")+"を練習できます":"練習するパートを選んでください"}</p>
    <button className="outline apply start" disabled={!song} onClick={()=>submit(value)}>この割り当てで開く</button>
  </>;
}

interface Actions {
  s: Session;
  act:(fn:()=>void)=>void;
  open:(p:Panel)=>void;
  select:(p:Passage,guided:boolean,start?:"join"|"next")=>void;
}
export function Cover() {
 return <span className="cover"><i/><svg viewBox="0 0 64 64" aria-hidden="true">
   <path fill="#334c47" d="M0 0H64V64H0Z"/><circle fill="#f6dbac" cx="40" cy="22" r="15"/>
   <path d="M0 46L26 17L60 52L64 64H0" fill="#96b197"/><path d="M0 57L64 24V64H0" fill="#162e2a"/>
   {seq(5).map(i=><path key={i} d={`M-4 ${40+i*5} Q17 ${33+i*5} 33 ${47+i*4} T68 ${38+i*6}`} stroke="#f6dbac" strokeWidth="1.25" fill="none"/>)}
   <path d="M6 7H18M6 10H13" stroke="#f7edcf" strokeWidth="1.5"/>
 </svg></span>;
}
export function Strip({s,act,open,select,zoom,toggleZoom}:Actions&{zoom:boolean;toggleZoom:()=>void}) {
 const {manual:m}=s.plan;
 const prev=adjacent(s.song,s.p,false), next=adjacent(s.song,s.p);
 const parts=Array.from(new Set(s.steps.map(step=>step.part)));

 const strip=<section className="songStrip">
     <button className="song lv-tip-host" onClick={()=>open("songs")}><Cover/><b>{s.song.title}</b><ChevronDown size={16}/><HoverTip start>曲を選ぶ・MIDIを開く</HoverTip></button>
     <div className="sectionNav">
       <button className="icon" aria-label="前の区間" disabled={s.busy||!prev} onClick={()=>prev&&select(prev,s.guided)}><ChevronLeft size={16}/></button>
       <button className="range" disabled={s.busy} onClick={()=>open("range")}><Repeat size={16}/><span><RangeLabel p={s.p} m={s.song.m}/></span>{s.slice.landing!=null&&<small>＋ 着地</small>}<ChevronDown size={16}/></button>
       <button className="icon" aria-label="次の区間" disabled={s.busy||!next} onClick={()=>next&&select(next,s.guided)}><ChevronRight size={16}/></button>
     </div>
     <div className="audio">
       <button className="folioToggle" aria-label={s.plan.paper?"楽譜を閉じる":"楽譜を開く"} aria-pressed={s.plan.paper} onClick={()=>act(()=>s.paper())}>
         <BookOpen size={16}/><span>{s.plan.paper?"楽譜を閉じる":"楽譜を開く"}</span><kbd>P</kbd>
       </button>
       <button className="icon" aria-label={zoom?"88鍵に戻す":"使用音域を拡大"} aria-pressed={zoom} disabled={s.busy} onClick={toggleZoom}>
         {zoom?<Minimize size={16}/>:<Maximize size={16}/>}
       </button>
       <button className="icon" aria-label="練習の設定" onClick={()=>open("options")}><Settings2 size={16}/></button>
     </div>
   </section>;
 return <>
   {strip}
   <section className="practiceStrip">
     <div className="modeSwitch"><Choice label="進め方" items={{guide:"おまかせ",manual:"手動"}}
       value={s.guided?"guide":"manual"} on={v=>{if((v==="guide")!==s.guided) select(s.p,!s.guided);}}/></div>
     {s.guided?<div className="practiceRoute" role="group" aria-label="おまかせの練習順">
       {parts.map((part,i)=>{
         const active=s.step.part===part&&!s.plan.finished;
         const done=s.steps.filter(x=>x.part===part).every(x=>s.completed(x));
         return <span className="stepPair" key={part}>
           {i>0&&<i aria-hidden="true"/>}
           <button className="routeStep" data-part={part} data-done={done} aria-current={active?"step":undefined}
             onClick={()=>act(()=>s.select(s.steps.findIndex(x=>x.part===part),performance.now()))}>
             <span className="routeMark">{done&&!active?<Check size={16}/>:part==="listen"?<Headphones size={16}/>:part==="finish"?<BookOpen size={16}/>:<i/>}</span>
             {labels[part]}
           </button>
         </span>;
       })}
     </div>:<div className="manualControls">
       <div className="hands"><Choice label="練習する手" items={handName} value={m.hand}
         disabled={(h:Hand)=>s.busy||(h==="b"?s.parts.length!==2:!s.parts.includes(h))}
         on={hand=>act(()=>s.change({hand}))}/>
         <CheckButton label="自動伴奏" value={s.back&&s.parts.length===2} disabled={s.busy||m.hand==="b"||s.parts.length!==2}
           on={()=>act(()=>s.change({back:!m.back}))}/>
       </div>
       <div className="stages"><Choice label="練習段階" items={modeName} value={m.mode} disabled={()=>s.busy}
         on={mode=>act(()=>s.change({mode,hint:mode==="recall"?1:0}))}/>
         {m.mode==="recall"&&<button className="hint" disabled={s.busy} onClick={()=>open("options")}>ヒント</button>}
       </div>
     </div>}
     <button className="speed lv-tip-host" disabled={s.busy} onClick={()=>open("speed")}><HoverTip>速さと目標</HoverTip>
       <strong>{s.speed}%</strong>{!s.guided&&<><span>/</span><small>目標 {m.goal}%</small></>}
       <span className="bpm">曲 ♩ {Math.round(s.time.at(s.cursor).bpm*s.speed/100)}</span><ChevronDown size={16}/>
     </button>
   </section>
 </>;
}
function instruction(s:Session) {
  if(s.run==="preparing") return s.report;
  if(s.run==="result"||(!s.live&&s.plan.finished))return "この区間の練習を終えました";
  if(s.peek!==undefined) return "試聴中。Escで元の位置に戻る";
  if(s.run==="paused") return "一時停止中。Spaceで再開できます";
  if(s.active==="sample") return "判定デモ 練習記録には含みません";
  if(s.report&&(!s.busy||s.beat<s.start)) return s.report;
  if(s.drill) return (s.waitingMode?"音を確認 ":s.drill.attempt===3?"少しゆっくり ":"前後をつなぐ ")+
    s.slice.groups.map(g=>g.notes.filter(n=>n.h===s.drill?.issue.n.h).map(n=>syll[n.k%12]).join("＋")).filter(Boolean).join("・");
  if(s.active==="listen") return "区間のお手本を試聴中";
  if(s.step.id==="listen") return (s.busy?"次は":"お手本を聴いて、")+handName[s.parts[0]]+"から始めます";
  if(s.step.mode==="learn"){
    const g=s.slice.groups[s.gate];
    if(!g) return "最後まで弾けました";
    return "「"+g.notes.map(n=>syll[n.k%12]).join("・")+"」を弾くと進みます";
  }
  if(s.beat<s.start) return "予備拍のあとに入ります";
  if(s.noCursor) return "動く目印を外して通します";
  if(s.step.id==="less") return "ロールに合わせて弾きましょう";
  return s.guided&&s.plan.series?"あと1周そろえば次へ":"止まらず、最後まで弾きましょう";
}
export function Transport({s,act,open}:Actions) {
  const after=s.guided?s.steps[s.index+1]:undefined;
  const next=after?.part===s.step.part?(after.id==="score"?"楽譜へ":"拍に合わせる"):after?labels[after.part]+"へ":"";
  const turn=s.peek!==undefined?"音取り":s.drill?"部分練習":s.active==="sample"?"判定デモ":s.active==="listen"?"お手本":
    s.guided?(s.step.id==="listen"&&!s.busy?"最初の練習":s.step.text):s.round+"周目";
  const text=instruction(s);
  return <footer>
    <div className="footLeft">
      <button className="icon" aria-label="操作方法" onClick={()=>open("help")}><CircleHelp size={16}/></button>
      <span className="turn" aria-live="polite">{turn}</span><TruncText className="actionText" text={text}/>
    </div>
    <div className="transport">
      <button className="icon" aria-label="区間の先頭に戻す (R)" onClick={()=>act(()=>s.stop())}><RotateCcw size={16}/></button>
      {s.run==="preparing"?null:s.drill?<button className="listen outline" onClick={()=>act(()=>s.skip(performance.now()))}>元の区間へ</button>:
        s.guided&&s.busy&&s.active!=="listen"&&s.active!=="sample"?
        (after?<button className="listen outline skipStep lv-tip-host" onClick={()=>act(()=>s.skip(performance.now()))}><SkipForward/>{next}<kbd>→</kbd><HoverTip>今の練習をスキップ</HoverTip></button>:
        <button className="listen outline" onClick={()=>act(()=>s.paper())}>{s.plan.paper?"ヒントを戻す":"楽譜に戻る"}<kbd>P</kbd></button>):
        <button className="listen outline" disabled={s.busy&&!s.demo&&s.active!=="sample"}
          onClick={()=>act(()=>s.busy?s.stop():s.begin(performance.now(),"listen"))}>{s.busy?<Square/>:<Headphones/>}{s.busy?"停止":"お手本を聞く"}<kbd>L</kbd></button>}
      <button className="start outline" onClick={()=>act(()=>s.toggle(performance.now()))}>{s.run==="preparing"?<Square/>:s.live?<Pause/>:<Play/>}
        {s.run==="preparing"?"開始を取り消す":s.live?"一時停止":s.run==="paused"?"再開":s.guided&&s.plan.finished?"もう一度":s.guided&&s.index>0?"続きから":"練習開始"}<kbd>Space</kbd>
      </button>
    </div>
  </footer>;
}
export function RangeMenu({s,select}:Actions) {
  const {m,bars}=s.song;
  const [p,set]=useState<Passage>(s.p);
  const list=passageButtons(s);
  const valid=p.start>=0&&p.end>p.start&&p.end<=bars*m&&hands(s.song,p).length>0;
  return <>
    <div className="parts">{list.map(a=>{
      const q={start:a,end:Math.min(a+2*m,bars*m),land:p.land};
      return <button className={p.start===a&&q.end===p.end?"selected":""} key={a} onClick={()=>set(q)}><RangeLabel p={q} m={m}/></button>;
    })}</div>
    {(["start","end"] as const).map(key=><div className="adjust" key={key}>
      <span>{key==="start"?"開始":"終了"}</span>
      <button aria-label={key+" 半拍前"} onClick={()=>set({...p,[key]:clamp(p[key]-.5,0,m*bars)})}>−</button>
      <label><input type="number" autoComplete="off" aria-label={key==="start"?"開始小節":"終了小節"} min={1} max={bars}
        value={key==="start"?Math.floor(p.start/m)+1:Math.ceil(p.end/m)}
        onChange={e=>set({...p,[key]:(clamp(Math.round(+e.target.value),1,bars)-(key==="start"?1:0))*m})}/> 小節</label>
      <button aria-label={key+" 半拍後"} onClick={()=>set({...p,[key]:clamp(p[key]+.5,0,m*bars)})}>＋</button>
    </div>)}
    <b><RangeLabel p={p} m={m}/></b>
    <CheckButton label="次の入りまで弾く（着地）" value={p.land} on={()=>set({...p,land:!p.land})}/>
    {!valid&&<p role="alert">音がある区間を選んでください。</p>}
    <button className="outline apply start" disabled={!valid} onClick={()=>select(p,true)}>この区間で練習</button>
  </>;
}
function passageButtons(s:Session) {
  const span=s.song.m*2;
  return [...new Set(s.song.notes.map(n=>Math.floor(n.t/span)*span))].slice(0,120);
}
export function Options({s,act,close,panel,showFingers,onFingers}:{
  s:Session;act:Actions["act"];close:()=>void;panel:Panel;showFingers:boolean;onFingers:(show:boolean)=>void;
}) {
  const [fingers,setFingers]=useState(showFingers);
  const [speed,setSpeed]=useState(s.plan.speed);
  const [m,set]=useState(s.plan.manual);
  const [delay,setDelay]=useState(s.delay);
  const slider=(title:string,value:number,on:(v:number)=>void,min=30,max=100,unit="%")=><label className="field">
    {title} {value}{unit}<input type="range" aria-label={title} min={min} max={max} value={value} onChange={e=>on(Number(e.target.value))}/>
  </label>;
  return <>
    {panel==="speed"&&slider("速さ",speed,setSpeed)}
    {!s.guided&&<>
      {slider("目標",m.goal,goal=>set({...m,goal}))}
      <CheckButton label="自動伴奏" disabled={m.hand==="b"||s.parts.length===1} value={m.back&&m.hand!=="b"&&s.parts.length===2} on={()=>set({...m,back:!m.back})}/>
      <CheckButton label="繰り返し" value={m.repeat} on={()=>set({...m,repeat:!m.repeat})}/>
      <div className="field">予告<Choice label="予告" value={String(m.hint)} items={{0:"鍵盤とロール",1:"ロールだけ",2:"拍の線だけ"}} on={v=>set({...m,hint:Number(v)})}/></div>
    </>}
    {panel==="options"&&<CheckButton label="指番号" value={fingers} on={()=>setFingers(!fingers)}/>}
    {panel==="options"&&slider("入力の遅れを補正",delay,setDelay,-150,150," ms")}
    <button className="outline apply start" onClick={()=>act(()=>{
      if (fingers!==showFingers) onFingers(fingers);
      if (m!==s.plan.manual || speed!==s.plan.speed || delay!==s.delay) {
        s.delay=delay;
        s.change(m,speed);
      }
      close();
    })}>適用する</button>
  </>;
}
export function Results({s,select,act}:Actions) {
  const last=s.last!;
  const next=adjacent(s.song,s.p);
  const join=adjacent(s.song,s.p,true,true);
  return <>
    <p><RangeLabel p={s.p} m={s.song.m}/> {handName[last.hand]} {last.speed}% {last.paper?"楽譜":"ロール"} {last.back?"伴奏あり":"伴奏なし"} {last.hint===0?"予告あり":last.hint===1?"鍵盤予告なし":"目印なし"}</p>
    <div className="results"><div>合った音<b>{last.pitch} / {last.count+last.extra}</b></div>
      <div>拍に合った音<b>{last.mode==="learn"?"採点なし":last.beat+" / "+last.count}</b></div></div>
    {next&&join&&<div className="linkParts lessonLinks">
      <button className="outline start" onClick={()=>select(next,true,"next")}><Play size={16}/><span>次の区間へ<b><RangeLabel p={next} m={s.song.m}/></b></span></button>
      <button className="outline" onClick={()=>select(join,true,"join")}><Link2 size={16}/><span>次とつなぐ<b><RangeLabel p={join} m={s.song.m}/></b></span></button>
    </div>}
    <div className="resultButtons">
      <button className="outline" onClick={()=>act(()=>s.begin(performance.now()))}>もう一度</button>
      {s.guided&&<button className="outline" onClick={()=>act(()=>{s.plan.done=[];s.select(0,performance.now(),true);})}>お手本から</button>}
      <button className="outline" onClick={()=>act(()=>s.stop())}>ここで終える</button>
    </div>
  </>;
}
