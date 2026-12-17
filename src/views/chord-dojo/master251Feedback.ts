import {formatMidiNoteForDisplay} from '../../components/music-keyboard/noteDisplay';
import type {LoopLap,LoopUpdate} from '../../domain/master251/loopSession';
import type {MasterWriteResult} from '../../domain/chordDojo/runtime';

/** Display spelling only: stored keys and the canonical target stay unchanged. */
export const masterKeyLabel=(name:string)=>name.replace(/([A-G])b/g,'$1♭');
const noteList=(notes:readonly number[])=>notes.slice(0,3).map(n=>masterKeyLabel(formatMidiNoteForDisplay(n,'scientific','flat'))).join(' · ')+(notes.length>3?` ほか${notes.length-3}音`:'');

export function masterWrongFeedback(expected:readonly number[],judged:readonly number[]|undefined,message:string){
 if(!judged||message==='音域（鍵盤の位置）が違います')return `✗ ${message}`;
 const held=[...new Set(judged)].sort((a,b)=>a-b),target=[...new Set(expected)].sort((a,b)=>a-b);
 const extra=held.filter(n=>!target.includes(n)),missing=target.filter(n=>!held.includes(n));
 const sides=[extra.length?`余分：${noteList(extra)}`:'',missing.length?`足りない：${noteList(missing)}`:''].filter(Boolean);
 return sides.length?`✗ ${sides.join(' ／ ')}`:`✗ ${message}`;
}

/** Shared scheduler degree. I remains visible across its two non-judged preparation beats. */
export function masterChordAt(playing:boolean,degree:LoopUpdate['degree'],auditioned:number,finished:boolean):number{
 if(finished)return 2;
 return playing?(degree==='V'?1:degree==='I'?2:0):auditioned;
}
export type MasterLapSave=MasterWriteResult|'pending';
/** UI only: a match, an eligible write, and a confirmed record are different facts. */
export const BPM_CHANGED_TEXT='BPM を変えたので、この周は数えません';
export function masterTurnLapFeedback(lap:Pick<LoopLap,'bpmChanged'|'allHit'|'anyHit'>,save?:MasterLapSave){
 if(lap.bpmChanged)return {kind:'ok' as const,text:BPM_CHANGED_TEXT};
 if(save==='retry'||save==='conflict')return {kind:'error' as const,text:'前の周の記録を保存できたか確認できませんでした。'};
 if(save==='pending')return {kind:'idle' as const,text:'練習記録を保存中…'};
 if(save==='saved')return {kind:'ok' as const,text:lap.allHit?'✓ 3つとも揃いました':'✓ 揃ったコードだけ記録しました'};
 if(lap.anyHit)return {kind:'ok' as const,text:lap.allHit?'3つとも揃いました（記録しません）':'一部のコードが揃いました（記録しません）'};
 return {kind:'ok' as const,text:'この周は記録しません'};
}
