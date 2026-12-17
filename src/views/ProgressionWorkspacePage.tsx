import { Check, ChevronLeft, Copy, Pencil, Trash2 } from "lucide-react";
import { FavoriteDots, HoverTip, Popover, Select, useTransientFlag } from "../components/ui";
import { FavoriteIcon } from "../components/icons";
import { ProgressionArtwork } from "../components/ProgressionArtwork";
import { ProgressionMidiControl } from "../components/ProgressionMidiControl";
import { buildProgressionMidi } from "../domain/midiExport";
import { displayKey } from "../domain/displayLabels";
import { formatProgressionText } from "../domain/progressionText";
import { classifyProgression, progressionTagLabel, suppressAutoTag } from "../domain/progressionClassification/mod";
import { isProgressionMidiExportEnabled } from "../midiExport/featureFlag";
import { displayChordLabel } from "../ui/chordText";
import { progressionBars, progressionSourceKind, progressionSourceLabels } from "./vault/progressionFacts";
import { registerCloseBlocker } from "../store/closeBlocker";
import { PracticeProgressBadge } from "../components/practice/PracticeProgressBadge";
import { describeBlockMemo } from "./captureLabels";
import { useCallback,useEffect,useMemo,useRef,useState,type CSSProperties } from 'react';
import { CorrectionWorkspace, type ProgressionWorkspaceOptions } from '../components/correction-workspace/CorrectionWorkspace';
import { WorkspaceSaveForm } from '../components/correction-workspace/WorkspaceSaveForm';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { displayManualTag, ProgressionTagPills } from '../components/ProgressionTags';
import { playbackController } from '../audio/playbackController';
import { usePreviewSound } from '../components/PreviewSoundProvider';
import { progressionToWorkspace,workspaceToProgression,progressionChanges,progressionChangeCount,progressionVersion,progressionName,orderedProgressions,splitProgressionMemo,editProgressionMemo,resetProgressionCard } from '../domain/progressionWorkspace/progressionWorkspace';
import { createEditableProgression,quickCandidatesForSlot,buildAuthorReferenceIndex } from '../domain/progressionEditing';
import type { CorrectionModel } from '../domain/correction/correctionModel';
import type { EditResult } from '../domain/correction/edits';
import type { SaveRange } from '../domain/correction/saveCandidate';
import { midiExportDisabledReason,type ProgressionDetailViewProps } from './ProgressionDetailView';

/** Saved progressions use the correction workspace itself, not a second piano-roll editor. */
export function ProgressionWorkspacePage(props:ProgressionDetailViewProps&{showRomanNumerals?:boolean}){
 const {idea,block,copy,setToast,openProgression}=props;
 const controller=props.controller??playbackController;
 const {sound}=usePreviewSound();
 const [base,setBase]=useState(block);
 const [revision,setRevision]=useState(0);
 const initial=useMemo(()=>{const m=progressionToWorkspace(base);m.bpm=base.bpm??idea.bpm;return m;},[base,idea.bpm]);
 // V410-01: the chords and notes the edit session started with, kept across overwrite saves (the workspace remounts).
 const startRef=useRef<{id:string;model:CorrectionModel}>();
 if(startRef.current?.id!==block.id) startRef.current={id:block.id,model:initial};
 const startModel=startRef.current.model;
 const current=useRef(initial);
 const [memoOpen,setMemoOpen]=useState(false);
 const [deleteOpen,setDeleteOpen]=useState(false);
 const [title,setTitle]=useState<string>();
 // V420-REL 1-4b: the button's own width, so the field takes the same place when it opens.
 const [titleWidth,setTitleWidth]=useState<number>();
 const [leave,setLeave]=useState<()=>void>();
 const [dirty,setDirty]=useState(false);
 const [writePending,setWritePending]=useState(false);
 const [writeError,setWriteError]=useState<string>();
 const writing=useRef(false);
 const [selectedCardId,setSelectedCardId]=useState<string>();
 useEffect(()=>{if(!dirty)setBase(block);},[block]);
 const onModelChange=useCallback((model:CorrectionModel)=>{current.current=model;},[]);
 const onDirtyChange=useCallback((count:number)=>{setDirty(count>0);if(count===0)setWriteError(undefined);props.onDirtyChange?.(count>0);},[props.onDirtyChange]);
 const overwrite=useCallback(async (model:CorrectionModel)=>{
   if(writing.current)return false;
   const changes=progressionChanges(base,model);
   if(!Object.keys(changes).length)return true;
   writing.current=true;setWritePending(true);setWriteError(undefined);
   try {
    const result=await props.commitProgressionOverwrite(idea.id,base.id,base,changes);
    if(!result.ok){setWriteError(result.message);return false;}
    const saved=result.block;
    // The same write may finish while a new musical edit is being entered.
    // Keep that newer draft and disallow automatic navigation until it is saved.
    const later=current.current;
    const hasNewDraft=later!==model&&JSON.stringify(progressionChanges(base,model))!==JSON.stringify(progressionChanges(base,later));
    setBase(saved);
    if(hasNewDraft){
     const stillDirty=Object.keys(progressionChanges(saved,later)).length>0;
     setDirty(stillDirty);props.onDirtyChange?.(stillDirty);
     if(stillDirty)setWriteError('先に選んだ変更は保存しました。保存中に加えた変更が残っています。');
     return !stillDirty;
    }
    controller.stop();setRevision(v=>v+1);current.current=progressionToWorkspace(saved);setDirty(false);props.onDirtyChange?.(false);return true;
   } catch {
    setWriteError('Deckを保存できませんでした。編集内容は残っています。');
    return false;
   } finally {
    writing.current=false;setWritePending(false);
   }
 },[base,controller,idea.id,props.commitProgressionOverwrite,props.onDirtyChange]);
 useEffect(()=>()=>controller.stop(),[controller]);
 useEffect(()=>dirty?registerCloseBlocker({title:'変更を保存しますか？',message:'保存して閉じるか、保存しないか選んでください。',confirmLabel:'保存しない',cancelLabel:'戻る',saveLabel:'保存して閉じる',onSave:()=>overwrite(current.current)}):undefined,[dirty,overwrite]);
 useEffect(()=>{props.onSaveReady?.(()=>overwrite(current.current));return ()=>props.onSaveReady?.(undefined);},[props.onSaveReady,overwrite]);
 const guard=(action:()=>void)=>{if(writing.current)return;if(dirty){setWriteError(undefined);setLeave(()=>action);}else action();};
 const ordered=orderedProgressions(idea.progressionBlocks??[]);
 const authorIndex=useMemo(()=>buildAuthorReferenceIndex(props.ideas??[idea]),[props.ideas,idea]);
 const namesFor=useCallback((model:CorrectionModel,card:CorrectionModel['cards'][number])=>{
  const b=workspaceToProgression(base,model);b.chords=b.chords.map((c,i)=>({...c,eventId:model.cards[i]!.id}));
  const editable=createEditableProgression(b,model.context.meter);
  return quickCandidatesForSlot({editable,slotId:card.id,keySignature:base.detectedKey??idea.key,authorReferenceIndex:authorIndex}).slice(0,9).map(c=>c.chord);
 },[base,idea.key,authorIndex]);
 const applyRef=useRef<(result:EditResult)=>void>(()=>undefined);
 const editMeta=(model:CorrectionModel,changes:Partial<CorrectionModel>,label:string)=>applyRef.current({model:{...model,...changes},changed:true,kind:'name',label});
 const version=(model:CorrectionModel,name:string,range?:SaveRange)=>{
  const next=progressionVersion(base,model,name,range);
  const id=props.duplicateProgressionBlock(idea.id,base.id,next);
  if(!id){setToast('別の版を保存できませんでした','error');return false;}
  controller.stop();props.onDirtyChange?.(false);setToast('別の版として保存しました（元の進行はそのまま）','success');openProgression(idea.id,id);return true;
 };
 const [midiEnabled]=useState(isProgressionMidiExportEnabled);
 const showMidi=props.midiExportEnabled??midiEnabled;
 const renaming=useRef(false);
 /** V420-FIX1: where the title input starts its caret; `"all"` keeps the keyboard's select-all. */
 const titleCaret=useRef<number|"all">("all");
 /** The caret nearest a point, only when the point lands on a character inside the title. */
 const caretAtPoint=(x:number,y:number,strong:HTMLElement):number|undefined=>{
  const doc=document as Document&{caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null};
  const position=doc.caretPositionFromPoint?.(x,y);
  const range=position?undefined:doc.caretRangeFromPoint?.(x,y);
  const node=position?.offsetNode??range?.startContainer;
  const offset=position?.offset??range?.startOffset;
  if(node===undefined||offset===undefined)return undefined;
  if(node!==strong&&!strong.contains(node))return undefined;
  return node.nodeType===Node.TEXT_NODE?offset:undefined;
 };
 /** H1: the progression's own name, else the song's title with the bars (as the Vault row names it) instead of 「進行」. */
 const shownName=(b:typeof base)=>splitProgressionMemo(b.memo).name??progressionName(b).replace(/^進行/,idea.title.trim()||'進行');
 /** H1/C3: Enter or leaving the field decides; Esc goes back; an empty name keeps the old one. Saved only by 「保存」. */
 const rename=(value:string|undefined)=>{
  if(!renaming.current)return;renaming.current=false;setTitle(undefined);
  const name=value?.trim();const model=current.current;const editing=workspaceToProgression(base,model);
  if(!name||name===shownName(editing))return;
  // A progression without its own name shows the song's title with its bars; a new name keeps those bars.
  const bars=splitProgressionMemo(editing.memo).name?undefined:progressionName(editing).match(/（([^（）]*)）$/)?.[1];
  editMeta(model,{progressionMemo:editProgressionMemo(editing.memo,{name:bars&&!/[）)]$/.test(name)?`${name}（${bars}）`:name})},'題名を変更');
 };
 const [copied,triggerCopied]=useTransientFlag(1100);
 const [favPop,triggerFavPop,clearFavPop]=useTransientFlag(300);
 const copyChords=(chords:Parameters<typeof formatProgressionText>[0])=>{void (async()=>{try{await navigator.clipboard.writeText(formatProgressionText(chords));triggerCopied();setToast('コードをコピーしました','success');}catch{setToast('コピーできませんでした','error');}})();};
 const options:ProgressionWorkspaceOptions={base,namesFor,startModel,onModelChange,selectedCardId,onSelectedCardChange:setSelectedCardId,
  header:(model,apply)=>{applyRef.current=apply;const editing=workspaceToProgression(base,model);const name=shownName(editing);const memo=splitProgressionMemo(editing.memo);const key=base.detectedKey??idea.key;
   let midi:{result?:ReturnType<typeof buildProgressionMidi>;disabledReason?:string}|undefined;
   if(showMidi){try{midi={result:buildProgressionMidi(editing,{ideaBpm:idea.bpm})};}catch(error){midi={disabledReason:midiExportDisabledReason(error)};}}
   const autoTags=classifyProgression({block:editing,key});
   // P26 C3 R9-3/R10: own tags first, then the automatic ones; three pills at rest and the rest behind ＋N.
   const shownTags=[...editing.tags.map(t=>({id:t,label:displayManualTag(t),mine:true})),...[...autoTags.sourceTags,...autoTags.featureTags,...autoTags.useTags,...autoTags.moodTags].map(t=>({id:t.tagId,label:progressionTagLabel(t.tagId),mine:false}))];
   const writeTags=(tags:string[],suppressed=editing.suppressedAutoTags)=>editMeta(model,{progressionTags:tags,progressionSuppressedAutoTags:suppressed},'タグを変更');
   const removeTag=(tag:{id:string;mine:boolean})=>{
    if(tag.mine) writeTags(editing.tags.filter(t=>t!==tag.id));
    else writeTags(editing.tags,suppressAutoTag(editing.suppressedAutoTags,tag.id));
   };
   const addTag=(tag:string)=>{
    if(!tag||editing.tags.includes(tag)||shownTags.some(t=>t.label===tag)) return false;
    writeTags([...editing.tags,tag]);
    return true;
   };
   const saved=new Date(base.capturedAt);
   return <div className="lv-cw-file lv-progression-file">
    <div className="lv-progression-row">
     <button type="button" className="lv-progression-back" onClick={()=>guard(props.openVault)}><ChevronLeft size={16} aria-hidden="true"/>Deck</button>
     <span className="lv-r6-session-label">進行の編集</span>
     <span className="lv-progression-spacer"/>
     <button type="button" className="lv-progression-icon lv-tip-host" data-copied={copied?"true":undefined} aria-label="コードをコピー" onClick={()=>copyChords(editing.chords)}><span className="lv-copy-icon" aria-hidden="true">{copied?<Check className="lv-copy-icon-ok" size={16}/>:<Copy size={16}/>}</span><HoverTip placement="top">{copied?'コピーしました':'コードをコピー'}</HoverTip></button>
     {midi?<ProgressionMidiControl label="MIDI を DAW へ" ariaLabel="MIDI を DAW へ" progressionName={name} result={midi.result} setToast={setToast} actions={props.midiExportActions}/>:null}
     <button type="button" className="lv-progression-icon lv-progression-delete lv-tip-host" data-testid="progression-delete" aria-label="このコード進行を削除する" onClick={()=>setDeleteOpen(true)}><Trash2 size={16} aria-hidden="true"/><HoverTip end>このコード進行を削除する</HoverTip></button>
    </div>
    <div className="lv-r6-editor-hero" data-testid="progression-record-hero">
      <ProgressionArtwork />
      <div className="lv-r6-hero-identity">
        <div className="lv-progression-row lv-r6-identity-row">
     {title!==undefined
      ?<input className="lv-progression-title-input" aria-label="進行の題名" autoFocus defaultValue={title} style={titleWidth===undefined?undefined:{"--lv-title-w":`${titleWidth}px`} as CSSProperties} onFocus={e=>{const at=titleCaret.current;if(typeof at==='number')e.currentTarget.setSelectionRange(at,at);else e.currentTarget.select();}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();rename(e.currentTarget.value);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();rename(undefined);}}} onBlur={e=>rename(e.currentTarget.value)} autoComplete="off" />
      :<button type="button" className="lv-progression-title lv-tip-host" aria-label={`題名「${name}」を変える`} onClick={(event)=>{setTitleWidth(event.currentTarget.getBoundingClientRect().width);renaming.current=true;const strong=event.currentTarget.querySelector<HTMLElement>('strong');titleCaret.current=event.detail>0&&strong?caretAtPoint(event.clientX,event.clientY,strong)??name.length:"all";setTitle(name);}}><strong data-testid="progression-title" data-selectable>{name}</strong><Pencil size={16} aria-hidden="true"/><HoverTip placement="top">押すと題名を変えられます</HoverTip></button>}
     <button type="button" className="lv-progression-icon lv-fav-btn lv-tip-host" data-pop={favPop?"true":undefined} aria-label={block.pinned?'お気に入りから外す':'お気に入りに入れる'} aria-pressed={Boolean(block.pinned)} onClick={()=>{if(!block.pinned)triggerFavPop();else clearFavPop();props.updateProgressionBlock(idea.id,base.id,{pinned:!block.pinned});}}><FavoriteIcon size={16} fill={block.pinned?'currentColor':'none'}/><FavoriteDots/><HoverTip placement="top">{block.pinned?'お気に入りから外す':'お気に入りに入れる'}</HoverTip></button>
        </div>
    <div className="lv-progression-row lv-progression-row2">
     <span className="lv-progression-fact">{key?displayChordLabel(displayKey(key)??key):'キー未設定'}</span>
     <span className="lv-progression-fact">{base.timeSignature??'4/4'}</span>
     <span className="lv-progression-fact">{progressionBars(editing)} 小節</span>
     <span className="lv-progression-fact">{editing.chords.length} コード</span>
     <span className="lv-progression-fact" data-kind="source">{progressionSourceLabels[progressionSourceKind(base)]}</span>
     {Number.isNaN(saved.getTime())?null:<span className="lv-progression-fact">{saved.getMonth()+1}/{saved.getDate()} に保存</span>}
     <PracticeProgressBadge block={base} effectiveKeySignature={key}/>
     <span className="lv-progression-cap">タグ</span>
     <ProgressionTagPills tags={shownTags} onRemove={removeTag} onAdd={addTag}/>
     {memo.free||memoOpen
       ?<label className="lv-progression-memo"><span className="lv-progression-cap">メモ</span><input aria-label="メモ" placeholder="メモを書く（あとで思い出すための一言）" autoFocus={memoOpen&&!memo.free} value={memo.free} onBlur={e=>{if(!e.currentTarget.value)setMemoOpen(false);}} onChange={e=>editMeta(model,{progressionMemo:editProgressionMemo(editing.memo,{free:e.target.value})},'メモを変更')} autoComplete="off" /></label>
       :<button type="button" className="lv-progression-tag" data-add data-testid="progression-memo-add" onClick={()=>setMemoOpen(true)}>＋ メモ</button>}
     {memo.codes.length?<Popover label="取り込みのメモ" className="lv-progression-memo-pop" openOnHover trigger={props=><button type="button" className="lv-progression-memo-pill" data-testid="progression-memo-codes" {...props}><span aria-hidden="true">●</span> 取り込みのメモ {memo.codes.length}</button>}><p className="lv-progression-memo-full">{describeBlockMemo(memo.codes.join("; "))}</p></Popover>:null}
     {ordered.length>1?<label className="lv-progression-selector">この曲の進行 {ordered.length}<Select aria-label="この曲の進行" value={base.id} onChange={e=>{const id=e.target.value;guard(()=>openProgression(idea.id,id));}}>{ordered.map(b=><option key={b.id} value={b.id}>{progressionName(b)}{b.memo?.includes('別の版')?'・別の版':''}</option>)}</Select></label>:null}
    </div>
      </div>
    </div>
   </div>;},
  save:(model,range,reset)=><WorkspaceSaveForm progression={{base,model,range,onOverwrite:()=>overwrite(model),writing:writePending,saveError:writeError,onVersion:(name,scope)=>version(model,name,scope),onDiscard:reset,changes:progressionChangeCount(base,model),selectedCardId,onResetSelected:()=>{if(selectedCardId)applyRef.current(resetProgressionCard(base,model,selectedCardId));}}}/>,
 };
 return <div className="lv-capture-content lv-progression-page" data-progression-detail-view>
  <CorrectionWorkspace key={`${base.id}:${revision}`} model={initial} harmonyKey={block.detectedKey ?? idea.key} timeline={base.chords} fileName={progressionName(base)} previewSound={sound} controller={controller} fullSource={{kind:'detail',id:`idea:${idea.id}:progression:${base.id}`}} onPlaybackError={e=>setToast(e instanceof Error?e.message:'再生できません','error')} onChooseAnotherMidi={()=>undefined} blockCandidates={[]} save={{ideas:[],defaultNextAction:'',copy,titleFor:()=>'',onCreate:()=>undefined,onAppend:()=>false,onCopyMemo:()=>false}} progression={options} onDirtyChange={onDirtyChange} showDegrees={props.showRomanNumerals??true} onNotice={setToast}/>
  <ConfirmDialog open={deleteOpen} title={`「${shownName(base)}」を削除しますか？`} description="この進行を Deck から削除します。削除直後は右下の「元に戻す」から戻せます。" confirmLabel="進行を削除" cancelLabel="戻る" tone="danger" onConfirm={()=>{setDeleteOpen(false);guard(()=>props.requestDelete(idea,base));}} onCancel={()=>setDeleteOpen(false)}/>
  <ConfirmDialog open={Boolean(leave)} title="変更を保存しますか？" description={writeError??"この進行には、まだ保存していない変更があります。保存しないで移ると、その変更は消えます。"} confirmLabel="保存して移る" cancelLabel="戻る" secondaryLabel="保存しない" secondaryTone="danger" busy={writePending} onConfirm={()=>{const action=leave;void overwrite(current.current).then((saved)=>{if(saved){setLeave(undefined);action?.();}});}} onSecondary={()=>{props.onDirtyChange?.(false);const action=leave;setLeave(undefined);action?.();}} onCancel={()=>setLeave(undefined)}/>
 </div>;
}
