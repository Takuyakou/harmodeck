// @vitest-environment jsdom
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {playbackController} from '../audio/playbackController';
import {makeIdea} from '../domain/testFactory';
import {parseChordLabel} from '../domain/chords';
import {resolveTimelineItemVoicing} from '../domain/voicing';
import {progressionToWorkspace} from '../domain/progressionWorkspace/progressionWorkspace';
import type {SavedProgressionBlock} from '../domain/types';
import {appCopy} from '../i18n';
import {ProgressionDetailView,type ProgressionDetailViewProps} from './ProgressionDetailView';
import {PreviewSoundProvider} from '../components/PreviewSoundProvider';
import {firstCloseBlocker} from '../store/closeBlocker';
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const roots:Root[]=[];
afterEach(async()=>{for(const root of roots.splice(0))await act(async()=>root.unmount());vi.restoreAllMocks();document.body.replaceChildren();localStorage.clear();});
const block=():SavedProgressionBlock=>({id:'block',summaryText:'Cmaj7 turnaround',chords:['Cmaj7','F7','G7'].map((name,i)=>({eventId:`e${i}`,bar:i+1,beat:1,durationBeats:4,chord:parseChordLabel(name)!,confidence:0.2,alternatives:[{chord:parseChordLabel('Dm7')!,confidence:0.8}],warnings:['low-confidence']})),memo:'ambiguous-bass; 区切り3（1〜3小節）; 自由メモ',tags:['turnaround'],detectedKey:'C',bpm:92,timeSignature:'4/4',lengthBars:3,capturedAt:'2026-07-18T00:00:00.000Z',analyzerVersion:'synthetic'});
async function mount(extra:Partial<ProgressionDetailViewProps>={}){
 const b=extra.block??block();const props:ProgressionDetailViewProps={idea:makeIdea({id:'idea',title:'Night Loop',progressionBlocks:[b]}),block:b,updateProgressionBlock:vi.fn(()=>true),commitProgressionOverwrite:vi.fn(async (_idea,_block,base,changes)=>({ok:true as const,block:{...base,...changes}})),duplicateProgressionBlock:vi.fn(()=> 'version'),openProgression:vi.fn(),openIdea:vi.fn(),openVault:vi.fn(),requestDelete:vi.fn(),setToast:vi.fn(),copy:appCopy.ja,...extra};
 vi.spyOn(playbackController,'play').mockResolvedValue();vi.spyOn(playbackController,'toggle').mockResolvedValue();
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);roots.push(root);
 const render=async(p:ProgressionDetailViewProps)=>act(async()=>root.render(<PreviewSoundProvider><ProgressionDetailView {...p}/></PreviewSoundProvider>));await render(props);
 const button=(text:string)=>[...container.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===text)!;
 const click=async(text:string)=>act(async()=>button(text).click());
 const select=async(index=0)=>act(async()=>container.querySelectorAll<HTMLButtonElement>('[data-testid="correction-card"]')[index]!.click());
 return {container,props,button,click,select,render};
}
describe('ProgressionDetailView shared workspace',()=>{
 it('renders authored saved cards, notes, metadata and no analysis review UI',async()=>{const m=await mount();expect(m.container.querySelector('[data-testid="correction-workspace"][data-progression]')).not.toBeNull();expect(m.container.querySelector('[data-testid="correction-piano-roll"] .lv-cw-note')).not.toBeNull();expect(m.container.textContent).toContain('Cメジャー');expect(m.container.textContent).toContain('区切り3（1〜3小節）');expect(m.container.querySelector('[data-testid="correction-review-count"]')).toBeNull();expect(m.container.querySelector('[data-testid="correction-recommended"]')).toBeNull();expect(m.button('上書き保存').disabled).toBe(true);await m.select();expect(m.container.querySelector('[data-testid="correction-changed-tag"]')).toBeNull();});
 it('auditions exactly the voicing selected by the existing resolver',async()=>{const m=await mount();await m.select();expect(playbackController.play).toHaveBeenLastCalledWith(expect.anything(),expect.objectContaining({type:'chord',explicitMidiNotes:resolveTimelineItemVoicing(m.props.block.chords[0]!).midiNotes}));});
 it('preserves the full 100-card timeline when creating a version from a virtualized screen',async()=>{const b=block();b.chords=Array.from({length:100},(_,i)=>({...b.chords[i%3]!,eventId:`long-${i}`,bar:i+1}));const m=await mount({block:b});expect(progressionToWorkspace(b).cards).toHaveLength(100);await m.click('別の版として保存');await act(async()=>{[...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(b=>b.textContent==='保存')!.click();});expect(vi.mocked(m.props.duplicateProgressionBlock).mock.calls[0]![2]!.chords).toHaveLength(100);expect(m.props.openProgression).toHaveBeenCalledWith('idea','version');});
 it('splits through the shared card operation and saves cloned names and pitches',async()=>{const m=await mount();await m.select();await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-card-actions"] button')!.parentElement!.querySelectorAll<HTMLButtonElement>('button')[2]!.click());await m.click('上書き保存');const changes=vi.mocked(m.props.commitProgressionOverwrite).mock.calls[0]![3];expect(changes.chords).toHaveLength(4);expect(changes.chords![0]!.durationBeats).toBe(2);expect(changes.chords![1]!.chord).toEqual(changes.chords![0]!.chord);expect(resolveTimelineItemVoicing(changes.chords![1]!).midiNotes).toEqual(resolveTimelineItemVoicing(changes.chords![0]!).midiNotes);});
 it('renames with align off while retaining pitches and source MIDI, then resets history on save',async()=>{const b=block();b.chords[0]!.voicingMemory={sourceVoicing:{schemaVersion:1,source:'midi-extracted',representation:'simultaneous-voicing',midiNotes:[48,60,64,67],capturedForChordKey:'0:maj7:-:-',userVerified:true},playbackChoice:'SOURCE'};const m=await mount({block:b});await m.select();await act(async()=>m.container.querySelector<HTMLInputElement>('.lv-cw-check input')!.click());await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-name-candidates"] button:not([data-start])')!.click());expect(m.button('上書き保存').disabled).toBe(false);await m.click('上書き保存');const next=vi.mocked(m.props.commitProgressionOverwrite).mock.calls[0]![3].chords![0]!;expect(next.voicingMemory!.sourceVoicing).toEqual(b.chords[0]!.voicingMemory!.sourceVoicing);expect(resolveTimelineItemVoicing(next).midiNotes).toEqual(resolveTimelineItemVoicing(b.chords[0]!).midiNotes);expect(m.container.querySelector<HTMLButtonElement>('[data-testid="correction-undo"]')!.disabled).toBe(true);expect(m.button('上書き保存').disabled).toBe(true);expect(m.container.querySelector('[data-testid="correction-inspector-name"]')).not.toBeNull();});
 it('asks Save / Discard / Back before leaving and uses the same save-aware close blocker',async()=>{const dirty=vi.fn();const m=await mount({onDirtyChange:dirty});await m.select();await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-name-candidates"] button:not([data-start])')!.click());expect(dirty).toHaveBeenLastCalledWith(true);expect(firstCloseBlocker()?.onSave).toBeTypeOf('function');await m.click('Deck');expect(m.props.openVault).not.toHaveBeenCalled();const dialog=document.querySelector('[role="dialog"]')!;expect(dialog.textContent).toContain('保存して移る');expect(dialog.textContent).toContain('保存しない');await act(async()=>[...dialog.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.startsWith('戻る'))!.click());expect(m.props.openVault).not.toHaveBeenCalled();await m.click('Deck');await act(async()=>[...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(b=>b.textContent==='保存して移る')!.click());expect(m.props.commitProgressionOverwrite).toHaveBeenCalledOnce();expect(m.props.openVault).toHaveBeenCalledOnce();}); // V432-2 U16: the screen word is Deck now (was Vault)
 it('keeps the session start chord across an overwrite save: the footer reset returns the saved B, the 開始時 chip returns A',async()=>{
  const m=await mount();await m.select();
  await act(async()=>m.container.querySelector<HTMLInputElement>('.lv-cw-check input')!.click());
  const names=()=>[...m.container.querySelectorAll<HTMLButtonElement>('[data-testid="correction-name-candidates"] button')];
  const normal=()=>names().filter(button=>button.dataset.start===undefined);
  expect(names()[0]!.hasAttribute('data-start')).toBe(true);
  const startLabel=m.container.querySelector('[data-testid="correction-inspector-name"]')!.textContent;
  await act(async()=>normal()[0]!.click());
  expect(m.button('上書き保存').disabled).toBe(false);
  await m.click('上書き保存');
  expect(m.container.querySelector('[data-testid="correction-save-form"]')!.textContent).toContain('保存済み');
  expect(m.button('上書き保存').disabled).toBe(true);
  await act(async()=>normal()[0]!.click());
  expect(m.container.querySelector('[data-testid="progression-reset-card"]')).not.toBeNull();
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="progression-reset-card"]')!.click());
  expect(m.container.querySelector('[data-testid="correction-save-form"]')!.textContent).toContain('保存済み');
  await act(async()=>normal()[0]!.click());
  expect(m.container.querySelector('[data-testid="correction-save-form"]')!.textContent).toContain('未保存の変更 1 件');
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-start]')!.click());
  expect(m.container.querySelector('[data-testid="correction-inspector-name"]')!.textContent).toBe(startLabel);
  expect(m.container.querySelector('[data-testid="correction-save-form"]')!.textContent).toContain('未保存の変更 1 件');
 });
 it('keeps the selected draft, undo and dirty guard after rejection, and only leaves after a successful retry',async()=>{
  const dirty=vi.fn();
  const save=vi.fn<ProgressionDetailViewProps["commitProgressionOverwrite"]>()
   .mockResolvedValueOnce({ok:false,message:'合成の保存失敗'})
   .mockImplementationOnce(async (_idea,_block,base,changes)=>({ok:true,block:{...base,...changes}}));
  const m=await mount({onDirtyChange:dirty,commitProgressionOverwrite:save});
  await m.select();
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-name-candidates"] button:not([data-start])')!.click());
  const name=m.container.querySelector('[data-testid="correction-inspector-name"]')!.textContent;
  await m.click('上書き保存');
  expect(m.container.querySelector('[data-testid="progression-overwrite-error"]')?.textContent).toBe('未保存：合成の保存失敗');
  expect(m.container.querySelector('[data-testid="correction-inspector-name"]')?.textContent).toBe(name);
  expect(m.container.querySelector<HTMLButtonElement>('[data-testid="correction-undo"]')?.disabled).toBe(false);
  expect(m.button('上書き保存').disabled).toBe(false);
  expect(dirty).toHaveBeenLastCalledWith(true);
  await m.click('Deck');
  expect(m.props.openVault).not.toHaveBeenCalled();
  await act(async()=>[...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(b=>b.textContent==='保存して移る')!.click());
  expect(save.mock.calls[1]![1]).toBe(save.mock.calls[0]![1]);
  expect(save.mock.calls[1]![3]).toEqual(save.mock.calls[0]![3]);
  expect(m.props.openVault).toHaveBeenCalledOnce();
  expect(dirty).toHaveBeenLastCalledWith(false);
 });
 it('clears a write error when Undo restores the stored version, then permits saving after Redo',async()=>{
  const failed=vi.fn<ProgressionDetailViewProps["commitProgressionOverwrite"]>()
   .mockResolvedValue({ok:false,message:'合成書き込みエラー'});
  const m=await mount({commitProgressionOverwrite:failed});
  await m.select();
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-name-candidates"] button:not([data-start])')!.click());
  await m.click('上書き保存');
  expect(m.container.querySelector('[data-testid="progression-overwrite-error"]')).not.toBeNull();
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-undo"]')!.click());
  expect(m.container.querySelector('[data-testid="progression-overwrite-error"]')).toBeNull();
  expect(m.container.querySelector('[data-testid="correction-save-form"]')?.textContent).toContain('保存済み');
  expect(m.button('上書き保存').disabled).toBe(true);
  expect(firstCloseBlocker()).toBeUndefined();
  await act(async()=>m.container.querySelector<HTMLButtonElement>('[data-testid="correction-redo"]')!.click());
  expect(m.button('上書き保存').disabled).toBe(false);
  await m.click('上書き保存');
  expect(failed).toHaveBeenCalledTimes(2);
 });
 it('refreshes the practice badge when the same saved block changes externally',async()=>{const m=await mount();const next={...m.props.block,memo:'区切り4（1〜3小節）'};await m.render({...m.props,block:next});expect(m.container.querySelector('[data-testid="progression-title"]')!.textContent).toBe('区切り4（1〜3小節）');});
});
