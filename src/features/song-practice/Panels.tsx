import { useState, type ReactNode } from "react";

import { BadgeCheck, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Headphones, Link2, Maximize, Minimize, Pause, Play, Repeat, RotateCcw, Settings2, SkipForward, Square, X } from "lucide-react";
import { Modal } from "../../components/Modal";
import type { PresenceRender } from "../../components/motion/Presence";
import { SegmentedControl } from "../../components/ui/controls";
import { HoverTip } from "../../components/ui/HoverTip";
import { TruncText } from "../../components/ui/TruncText";
import { name, seq, syll } from "./Engraving";
import { assign, type Assignment, type Award, type Source } from "./library";
import { adjacent, type Session } from "./Session";
import { clamp, handName, hands, labels, modeName, timeline, type Passage, type Hand } from "./score";
import type { SongOutput } from "./output";

export type Panel="assign"|"range"|"speed"|"help"|"result"|"options";
const titles={assign:"パートを割り当てる",range:"練習する区間",speed:"速さと目標",help:"操作方法",result:"練習の結果",options:"練習の設定"};
export function Dialog({panel,close,presence,children}:{panel:Panel;close:()=>void;presence?:PresenceRender;children:ReactNode}) {
  // The app's shared window motion: rises in, and stays drawn while it leaves.
  return <Modal ariaLabel={titles[panel]} onClose={presence?.state==="exit"?()=>undefined:close} unstyled layerClassName="hd-song songOverlay"
    panelClassName={"panel "+(panel==="result"?"end":panel)} presence={presence?.state} onPresenceTransitionEnd={presence?.onTransitionEnd}>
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
  /** Back to the song list. Stops sound and judging at once. */
  back:()=>void;
}
// Eight pictures and eight colourings (from the v5.1 song list mock). A new song gets the picture the
// fewest songs use (SongMeta.art); the id picks the colouring, so the same song keeps the same jacket.
const palettes=[
  ["#264847","#95b49f","#183334","#f6d9a9"],["#f2d2af","#d16e4f","#372e37","#f5ecce"],["#848cab","#d4caca","#302d47","#fff3cf"],
  ["#e5dfc8","#a9af89","#263c35","#b95242"],["#a74d40","#f2b99c","#482c36","#ffefd0"],["#254a59","#7cb6ba","#17353c","#efddac"],
  ["#ceb5c7","#99657a","#423546","#fff0ce"],["#c7b593","#614d46","#292c2a","#eee4c9"],
];
const line=(d:string,stroke:string,w=1,key?:number)=><path key={key} d={d} stroke={stroke} strokeWidth={w} fill="none"/>;
function picture(i:number,[bg,m,d,l]:string[]):ReactNode {
  switch(i) {
  case 0: return <>
    <circle cx="135" cy="66" r="43" fill={l}/><path d="M0 124L41 69 51 74 71 51 99 88 109 83 158 126V155H0" fill={m}/>
    <path d="M42 69L52 74 71 51 61 82 57 79 48 92 52 77" fill={l}/><path d="M71 51L100 89 109 83 166 135H83L93 117 70 81 63 86 74 69" fill={d} opacity=".55"/>
    <path d="M0 94L24 116 37 110 94 136 138 103 169 90 200 52V200H0" fill={d}/><path d="M0 135L146 135 166 155 200 152V200H0Z" fill={m} opacity=".35"/>
    {seq(10).map(j=>line(`M-4 ${131+j*6}Q48 ${109+j*5} 101 ${148+j*4}T207 ${134+j*6}`,l,1.35,j))}
    {seq(6).map(j=>line(`M${19+j*4} ${51-j*2}q2 -2 5 0q1 -3 5 -4`,j%2?d:bg,1.25,j))}</>;
  case 1: return <>
    {seq(5).map(j=><g key={j}><circle cx={28+37*j} cy="103" r="32" fill={j%2?d:m}/><circle cx={28+37*j} cy="103" r="18" fill={l}/><circle cx={28+37*j} cy="103" r="4" fill={d}/></g>)}
    {line("M0 57H200M0 149H200",d,1.6)}{seq(8).map(j=>line(`M0 ${160+j*4}H200`,d,.7,j))}</>;
  case 2: return <>
    <circle cx="145" cy="54" r="29" fill={l}/>{seq(22).map(j=>line(`M${-40+j*12} 2l-55 127`,m,1,j))}
    <path d="M0 148L60 98 91 122 154 82 205 107V200H0" fill={d}/>{seq(7).map(j=>line(`M0 ${145+j*7} q41 -29 98 -4t114 -3`,m,1,j))}</>;
  case 3: return <>{seq(5).map(j=><rect key={j} x={18+34*j} y={36+j*14} width="28" height="88" fill={j%2?m:d}/>)}<circle cx="145" cy="60" r="26" fill={l}/></>;
  case 4: return <>{seq(8).map(j=>line(`M-15 ${35+j*8} C60 -6 107 193 218 112`,l,3,j))}<circle cx="55" cy="149" r="27" fill={d}/><circle cx="160" cy="49" r="21" fill={m}/></>;
  case 5: return <><circle cx="132" cy="66" r="39" fill={l}/>{seq(14).map(j=><path key={j} d={`M-5 ${73+j*9} Q45 ${126+j*6} 99 ${99+j*7} T208 ${100+j*7}V210H-5`} fill={[bg,d,m][j%3]}/>)}</>;
  case 6: return <>{seq(9).map(j=><ellipse key={j} cx="100" cy="55" rx="22" ry="44" transform={`rotate(${j*40} 100 100)`} fill={j%2?l:m}/>)}<circle cx="100" cy="100" r="29" fill={d}/></>;
  default: return <>{seq(4).map(j=>line(`M${25+j*39} 34v99a22 22 0 0 1 -44 0`,j%2?d:l,21,j))}{line("M10 178H190",d,1)}</>;
  }
}
export function Cover({id="",art}:{id?:string;art?:number}) {
 const i=art??(parseInt(id.slice(0,2),16)%8||0), c=parseInt(id.slice(2,4),16)%palettes.length||0, colours=palettes[c];
 return <span className="cover"><i/><svg viewBox="0 0 200 200" aria-hidden="true">
   <rect width="200" height="200" fill={colours[0]}/>{picture(i,colours)}
   {line("M12 14H47M12 20H31",c%2?colours[2]:colours[3],2.6)}
 </svg></span>;
}
export function Strip({s,act,open,select,back,zoom,toggleZoom,art}:Actions&{zoom:boolean;toggleZoom:()=>void;art?:number}) {
 const {manual:m}=s.plan;
 const prev=adjacent(s.song,s.p,false), next=adjacent(s.song,s.p);
 const parts=Array.from(new Set(s.steps.map(step=>step.part)));

 const strip=<section className="songStrip">
     <button className="song lv-tip-host" aria-label="曲一覧に戻る" onClick={back}><span className="backTo"><ChevronLeft size={16}/>曲一覧</span><Cover id={s.song.id} art={art}/><b>{s.song.title}</b><HoverTip start>曲一覧に戻る</HoverTip></button>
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
const awards={cleared:["この区間をクリアしました","次の未クリア区間から続けられます。"],
  mastered:["習得済み","全小節の仕上げが完了しました。曲一覧からいつでも復習できます。"],
  review:["復習できました","習得済みの記録はそのまま残ります。"]};
export function Results({s,select,act,back,award}:Actions&{award?:Award}) {
  const last=s.last!;
  const next=adjacent(s.song,s.p);
  const join=adjacent(s.song,s.p,true,true);
  return <>
    <p><RangeLabel p={s.p} m={s.song.m}/> {handName[last.hand]} {last.speed}% {last.paper?"楽譜":"ロール"} {last.back?"伴奏あり":"伴奏なし"} {last.hint===0?"予告あり":last.hint===1?"鍵盤予告なし":"目印なし"}</p>
    {award&&<div className="earned" data-award={award}><BadgeCheck size={24}/><span><b>{awards[award][0]}</b><small>{awards[award][1]}</small></span></div>}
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
      <button className="outline" onClick={back}>曲一覧で見る</button>
    </div>
  </>;
}
