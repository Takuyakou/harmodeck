import {useEffect,useId,useRef,useState} from 'react';
import {Repeat2,X} from 'lucide-react';
import {Modal} from '../../../components/Modal';
import {Presence} from '../../../components/motion/Presence';
import {useSlidingPick} from '../../../components/motion/useSlidingPick';
import {SegmentedControl} from '../../../components/ui/controls';
import {CHORD_LEVELS,FIFTHS,MAJOR_KEYS,MODE_NAME,QUICK_SECS,RANDOM_KEY,READ_LEVELS,STAFF_NAMES,type ChordPrefs,type QuickLevel,type QuickMode,type QuickPrefs,type QuickSecs,type QuickStaff,type ReadPrefs} from './quickModel';

const asOptions=<T extends string,>(labels:readonly string[],value:(i:number)=>T)=>labels.map((label,i)=>({value:value(i),label}));
const SECS_OPTIONS=QUICK_SECS.map(s=>({value:String(s),label:`${s}秒`}));

/**
 * The one settings window of both modes. Save, キャンセル, ×, Esc and the backdrop all leave through `close`; the
 * shared Modal gives the focus back to the control that opened it. `running`: a timed round is under it (saving
 * goes back to before the start, and says so).
 */
export function QuickSettingsDialog({open,mode,prefs,running,onSave,onClose}:{
 readonly open:boolean;readonly mode:QuickMode;readonly prefs:QuickPrefs;readonly running:boolean;
 readonly onSave:(mode:QuickMode,next:ChordPrefs|ReadPrefs)=>void;readonly onClose:()=>void;
}){
 const id=useId();
 const [draft,setDraft]=useState<ChordPrefs|ReadPrefs>(prefs[mode]);
 // The window keeps the face it opened with while it leaves (the caller may change mode or prefs as it closes).
 const face=useRef({mode,running});
 if(open)face.current={mode,running};
 useEffect(()=>{if(open)setDraft(prefs[mode]);},[open]); // a fresh draft per opening only
 const leaving=!open;
 const close=(save:boolean)=>{if(leaving)return;if(save)onSave(face.current.mode,draft);onClose();};
 const read=face.current.mode==='read'?draft as ReadPrefs:undefined;
 const keyPick=useSlidingPick(read?String(read.key):undefined);
 const set=(patch:Partial<ReadPrefs & ChordPrefs>)=>setDraft(d=>({...d,...patch}));
 return <Presence show={open} exitMs={120}>{presence=><Modal ariaLabelledBy={id+'-title'} ariaDescribedBy={id+'-note'} onClose={()=>close(false)}
  closeOnBackdrop={!leaving} panelClassName="dojo-quick-settings p-5" layerClassName="z-[60]" presence={presence.state} onPresenceTransitionEnd={presence.onTransitionEnd}>
  <div className="dojo-quick-settings-head">
   <h2 id={id+'-title'}>{MODE_NAME[face.current.mode]}の設定</h2>
   <button type="button" className="dojo-quick-icon" aria-label="閉じる" onClick={()=>close(false)}><X size={16} aria-hidden="true"/></button>
  </div>
  <h3>時間</h3>
  <SegmentedControl fill label="時間" value={String(draft.secs)} options={SECS_OPTIONS} onChange={v=>set({secs:Number(v) as QuickSecs})}/>
  <h3>出題</h3>
  <SegmentedControl fill label="出題" value={String(draft.level)} options={asOptions(face.current.mode==='chord'?CHORD_LEVELS:READ_LEVELS,String)} onChange={v=>set({level:Number(v) as QuickLevel})}/>
  {read?<>
   <h3>譜表</h3>
   <SegmentedControl fill label="譜表" value={String(read.staff)} options={asOptions(STAFF_NAMES,String)} onChange={v=>set({staff:Number(v) as QuickStaff})}/>
   <div className="dojo-quick-key-title"><h3>キー</h3>
    <button type="button" className="dojo-quick-random" aria-pressed={read.key===RANDOM_KEY} data-testid="quick-key-random" onClick={()=>set({key:RANDOM_KEY})}><Repeat2 size={14} aria-hidden="true"/>12調ランダム</button></div>
   <div ref={keyPick} className="dojo-quick-keys lv-motion-pick" role="group" aria-label="キー">
    {MAJOR_KEYS.map((name,i)=><button type="button" key={name} className="lv-choice" aria-pressed={read.key===i} data-testid={`quick-key-${i}`}
     aria-label={`${name} メジャー（${FIFTHS[i]===0?'調号なし':`${FIFTHS[i]>0?'♯':'♭'}${Math.abs(FIFTHS[i])}`}）`} onClick={()=>set({key:i})}>
     <b>{name}</b><small>{FIFTHS[i]===0?'なし':`${FIFTHS[i]>0?'♯':'♭'}${Math.abs(FIFTHS[i])}`}</small></button>)}
   </div>
  </>:<>
   <h3>出題時にコードを鳴らす</h3>
   <SegmentedControl fill label="出題時にコードを鳴らす" value={(draft as ChordPrefs).playPrompt?'on':'off'}
    options={[{value:'off',label:'オフ'},{value:'on',label:'オン'}]} onChange={v=>set({playPrompt:v==='on'})}/>
  </>}
  <p id={id+'-note'} className="dojo-quick-settings-note">{read?'調号とオクターブを見て弾きます。ランダムでは問題ごとに調が変わります。':'12キーから出題します。基本ミックスはメジャー、マイナー、maj7、m7、7。転回形も、オクターブ違いも正解です。'}</p>
  <div className="dojo-quick-settings-actions">
   <button type="button" onClick={()=>close(false)}>キャンセル</button>
   <button type="button" className="dojo-quick-primary" data-testid="quick-settings-save" onClick={()=>close(true)}>{face.current.running?'保存して開始前に戻る':'設定を保存'}</button>
  </div>
 </Modal>}</Presence>;
}
