import {p12ThemeIdeas} from './p12ThemeFixture';
import {dojoLongIdeas} from './dojoLongFixture';
import {dojoJudgeIdeas} from './dojoJudgeFixture';
import {parseExtendedTextProgression} from '../domain/extendedTextProgression';
import {extendedTextSaveData} from '../domain/extendedTextSave';
import {parseChordLabel} from '../domain/chords';
import {normalizedChordKey} from '../domain/voicing';
import {makeIdea} from '../domain/testFactory';
import type {SavedProgressionBlock,SongIdea,VaultFolder} from '../domain/types';

const VAULT_FOLDER_A='10400000-0000-4000-8000-0000000000a1';
const VAULT_FOLDER_B='10400000-0000-4000-8000-0000000000b2';
/** P26 C12m: the one-screen Vault measurements (14 rows in one folder, 60 rows for the virtual list). */
const VAULT14_FOLDER='10400000-0000-4000-8000-0000000000d1';
const VAULT60_FOLDER='10400000-0000-4000-8000-0000000000e1';
const MANY_FOLDERS=['10400000-0000-4000-8000-0000000000c1','10400000-0000-4000-8000-0000000000c2','10400000-0000-4000-8000-0000000000c3','10400000-0000-4000-8000-0000000000c4'];

/** v5.1 D01-D10: the Deck regression scenario (open A with A1/A2, closed B with B1, 未分類 U1; C is empty). */
const DECK_D_FOLDER_A='10400000-0000-4000-8000-0000000000da';
const DECK_D_FOLDER_B='10400000-0000-4000-8000-0000000000db';
const DECK_D_FOLDER_C='10400000-0000-4000-8000-0000000000dc';

/** Stored as U1, B1, A2, A1; 新しい順 sorts A1, B1, U1, A2; the screen draws A1, A2, B, B1, 未分類, U1. */
function deckDIdeas():SongIdea[]{
 const rows:[string,string|undefined,string,string[]][]=[
  ['進行U1',undefined,'2026-11-18',['C','Am7','Fmaj7','G7']],
  ['進行B1',DECK_D_FOLDER_B,'2026-11-19',['Dm7','G7','Cmaj7','A7']],
  ['進行A2',DECK_D_FOLDER_A,'2026-11-17',['Ebmaj7','Cm7','Fm7','Bb7']],
  ['進行A1',DECK_D_FOLDER_A,'2026-11-20',['Fmaj7','Em7','Dm7','Cmaj7','Bb7','A7']],
 ];
 return rows.map(([title,folderId,day,labels],index)=>{
  const chords=labels.map((label,i)=>({eventId:`deck-d-${index}-${i}`,bar:i+1,beat:1,durationBeats:4,chord:parseChordLabel(label)!,confidence:1,alternatives:[],warnings:[]}));
  const block:SavedProgressionBlock={id:`10400000-0000-4000-8000-00000000d1${String(index).padStart(2,'0')}`,summaryText:title,startBar:1,endBar:labels.length,lengthBars:labels.length,timeSignature:'4/4',bpm:100,detectedKey:'C major',tags:[],capturedAt:`${day}T00:00:00.000Z`,analyzerVersion:'synthetic',sourceFingerprint:`deck-d-${index}`,userVerified:true,...(folderId?{folderId}:{}),chords};
  return makeIdea({id:`10400000-0000-4000-8000-00000000d2${String(index).padStart(2,'0')}`,title,key:'C major',bpm:100,progressionBlocks:[block]});
 });
}

/** P26 C5: the Vault screenshots' two folders (fixture builds only). */
export function p104Folders():VaultFolder[]{
 const variant=new URLSearchParams(globalThis.location?.search??'').get('p104');
 if(variant==='many')return MANY_FOLDERS.map((id,index)=>({id,name:`まとめ ${index+1}`,createdAt:'2026-11-01T00:00:00.000Z'}));
 if(variant==='vault14')return [{id:VAULT14_FOLDER,name:'14件フォルダ',createdAt:'2026-11-01T00:00:00.000Z'}];
 if(variant==='vault60')return [{id:VAULT60_FOLDER,name:'60件フォルダ',createdAt:'2026-11-01T00:00:00.000Z'}];
 if(variant==='deck-d'||variant==='deck-d-empty')return [
  {id:DECK_D_FOLDER_A,name:'フォルダA',createdAt:'2026-11-01T00:00:00.000Z'},
  {id:DECK_D_FOLDER_B,name:'フォルダB',createdAt:'2026-11-02T00:00:00.000Z'},
  ...(variant==='deck-d-empty'?[{id:DECK_D_FOLDER_C,name:'フォルダC',createdAt:'2026-11-03T00:00:00.000Z'}]:[]),
 ];
 if(variant!=='vault')return [];
 return [
  {id:VAULT_FOLDER_A,name:'制作中の曲 A',createdAt:'2026-11-01T00:00:00.000Z'},
  {id:VAULT_FOLDER_B,name:'練習用 B',createdAt:'2026-11-02T00:00:00.000Z'},
 ];
}

/** 200 synthetic rows in four folders: the R15/R18 performance fixture. */
function manyIdeas():SongIdea[]{
 const labels=['C','Am7','Fmaj7','G7'];
 return Array.from({length:200},(_,index)=>{
  const folderId=MANY_FOLDERS[index%MANY_FOLDERS.length]!;
  const chords:any[]=labels.map((label,i)=>{const chord=parseChordLabel(label)!;const pitches=[[48,55,60,64],[45,52,57,60],[41,48,53,57],[43,50,55,59]][i]!;return {eventId:`many-${index}-${i}`,bar:i+1,beat:1,durationBeats:4,chord,confidence:1,alternatives:[],warnings:[],voicingMemory:{sourceVoicing:{schemaVersion:1,source:'midi-extracted',representation:'simultaneous-voicing',midiNotes:pitches,bassNote:pitches[0],capturedForChordKey:normalizedChordKey(chord),userVerified:true},playbackChoice:'SOURCE'}};});
  const block:SavedProgressionBlock={id:`10400000-0000-4000-8000-0000000003${String(index).padStart(2,'0')}`,summaryText:`合成 ${index+1}`,pinned:index%5===0,startBar:1,endBar:4,lengthBars:4,timeSignature:'4/4',bpm:120,detectedKey:index%2===0?'C major':'C minor',tags:index%3===0?['まとめ']:[],memo:`区切り1（1〜4小節）; 合成 ${index+1}`,capturedAt:`2026-10-${String((index%28)+1).padStart(2,'0')}T00:00:00.000Z`,analyzerVersion:'synthetic',sourceFingerprint:`p26-many-${index}`,userVerified:true,folderId,chords};
  return makeIdea({id:`10400000-0000-4000-8000-0000000004${String(index).padStart(2,'0')}`,title:`合成進行 ${String(index+1).padStart(3,'0')}`,key:index%2===0?'C major':'C minor',bpm:120,progressionBlocks:[block]});
 });
}

/** The 7-row Vault fixture of the P26 screenshots; all names and chords are synthetic. */
function vaultIdeas():SongIdea[]{
 const rows:[string,number,string,string[]][]=[
  ['夜のスケッチ',15,'夜のスケッチ',['C','Am7','Fmaj7','G7','Em7','Am7','Dm7','G7','Cmaj7','A7','Dm7','G7','Cmaj7','Fmaj7','G7']],
  ['サビ前のメロディ',8,'サビ前のメロディ',['Dm7','G7','Cmaj7','Am7','Dm7','G7','Cmaj7','Cmaj7']],
  ['Aメロのループ',4,'Aメロのループ',['Am7','Fmaj7','Cmaj7','G7']],
  ['転調の練習',8,'転調の練習',['Ebmaj7','Cm7','Fm7','Bb7','Ebmaj7','Cm7','Fm7','Bb7']],
  ['ラスト 2 小節',4,'ラスト 2 小節',['Fm7','Bb7','Ebmaj7','Ebmaj7']],
  ['コード迷子',8,'コード迷子',['C','Ab','Fm7','G7','C','Ab','Fm7','G7']],
  ['朝のスケッチ',4,'朝のスケッチ',['Dm9','G13','Cmaj9','Cmaj9']],
 ];
 const tones:Record<string,number[]>={C:[48,55,60,64],Am7:[45,52,57,60],Fmaj7:[41,48,53,57],G7:[43,50,55,59],Em7:[40,47,52,55],Dm7:[38,45,50,53],Cmaj7:[48,55,59,62],A7:[45,52,55,59],Ebmaj7:[51,58,62,65],Cm7:[48,55,58,63],Fm7:[41,48,53,56],Bb7:[46,53,56,60],Ab:[44,51,56,60],Dm9:[50,57,60,64],G13:[43,50,53,57],Cmaj9:[48,55,59,62]};
 return rows.map(([title,bars,summary,labels],index)=>{
  const folderId=index<3?VAULT_FOLDER_A:index<5?VAULT_FOLDER_B:undefined;
  const block:SavedProgressionBlock={
   id:`10400000-0000-4000-8000-0000000001${String(index).padStart(2,'0')}`,
   summaryText:summary,
   pinned:index===0||index===4,
   startBar:1,endBar:bars,lengthBars:bars,timeSignature:'4/4',bpm:120,detectedKey:index<3?'C major':'Eb major',
   tags:index===0?['夜','ループ','候補','Aメロ','転調前','保存用']:[],
   memo:`区切り1（1〜${bars}小節）; 自由メモ`,
   capturedAt:`2026-11-${String(20-index).padStart(2,'0')}T00:00:00.000Z`,
   analyzerVersion:'synthetic',sourceFingerprint:`p26-vault-${index}`,userVerified:true,
   ...(folderId?{folderId}:{}),
   chords:labels.map((label,i)=>{
    const chord=parseChordLabel(label)!;
    const pitches=tones[label]??[48,55,60,64];
    return {eventId:`vault-${index}-${i}`,bar:i+1,beat:1,durationBeats:4,chord,confidence:1,alternatives:[],warnings:[],voicingMemory:{sourceVoicing:{schemaVersion:1,source:'midi-extracted',representation:'simultaneous-voicing',midiNotes:pitches,bassNote:pitches[0],capturedForChordKey:normalizedChordKey(chord),userVerified:true},playbackChoice:'SOURCE'}};
   }),
  };
  return makeIdea({id:`10400000-0000-4000-8000-0000000002${String(index).padStart(2,'0')}`,title,key:index<3?'C major':'Eb major',bpm:120,progressionBlocks:[block]});
 });
}

/** V431l: a MIDI-like progression whose chords stop before the next one (BPM not saved on the block). */
function gapIdea():SongIdea{
 const rows:[string,number,number,number][]=[
  ['Cmaj7',1,1,2],
  ['Fmaj7',2,1,4],
  ['G7',3,1,1],
  ['Am7',4,1,4],
 ];
 const block:SavedProgressionBlock={
  id:'10400000-0000-4000-8000-0000000000f1',
  summaryText:'Cmaj7 ・ Fmaj7 ・ G7 ・ Am7',
  startBar:1,endBar:4,lengthBars:4,timeSignature:'4/4',
  detectedKey:'C major',tags:[],capturedAt:'2026-11-05T00:00:00.000Z',
  analyzerVersion:'synthetic',sourceFingerprint:'p104-gaps',userVerified:true,
  chords:rows.map(([label,bar,beat,durationBeats],index)=>({
   eventId:`p104-gap-${index}`,bar,beat,durationBeats,chord:parseChordLabel(label)!,
   confidence:1,alternatives:[],warnings:[],
  })),
 };
 return makeIdea({id:'10400000-0000-4000-8000-0000000000f2',title:'すき間のある進行',bpm:96,key:'C major',progressionBlocks:[block]});
}

/** V431-A §1: 4, 8 and 16 bar rows at 240 BPM, for the end-of-playback scrollbar check. */
function lengthIdeas():SongIdea[]{
 const labels=['C','Am7','Fmaj7','G7'];
 return [4,8,16].map((bars,index)=>{
  const chords=Array.from({length:bars},(_,i)=>({eventId:`len-${bars}-${i}`,bar:i+1,beat:1,durationBeats:4,chord:parseChordLabel(labels[i%4]!)!,confidence:1,alternatives:[],warnings:[]}));
  const block:SavedProgressionBlock={id:`10400000-0000-4000-8000-0000000007${String(index).padStart(2,'0')}`,summaryText:`長さ ${bars} 小節`,startBar:1,endBar:bars,lengthBars:bars,timeSignature:'4/4',bpm:240,detectedKey:'C major',tags:[],capturedAt:`2026-10-0${index+1}T00:00:00.000Z`,analyzerVersion:'synthetic',sourceFingerprint:`len-${bars}`,userVerified:true,chords};
  return makeIdea({id:`10400000-0000-4000-8000-0000000006${String(index).padStart(2,'0')}`,title:`長さ ${bars} 小節`,key:'C major',bpm:240,progressionBlocks:[block]});
 });
}

/** P26 C12m: plain four-chord rows for the one-screen Vault measurements. */
function measuredIdeas(count:number,folderId:string|undefined,prefix:string):SongIdea[]{
 const labels=['C','Am7','Fmaj7','G7'];
 return Array.from({length:count},(_,index)=>{
  const chords=labels.map((label,i)=>({eventId:`${prefix}-${index}-${i}`,bar:i+1,beat:1,durationBeats:4,chord:parseChordLabel(label)!,confidence:1,alternatives:[],warnings:[]}));
  const block:SavedProgressionBlock={id:`10400000-0000-4000-8000-0000000009${String(index).padStart(2,'0')}`,summaryText:`${prefix} ${index+1}`,startBar:1,endBar:4,lengthBars:4,timeSignature:'4/4',bpm:120,detectedKey:'C major',tags:[],capturedAt:`2026-10-${String((index%28)+1).padStart(2,'0')}T00:00:00.000Z`,analyzerVersion:'synthetic',sourceFingerprint:`${prefix}-${index}`,userVerified:true,...(folderId?{folderId}:{}),chords};
  return makeIdea({id:`10400000-0000-4000-8000-0000000008${String(index).padStart(2,'0')}`,title:`${prefix} ${index+1}`,key:'C major',bpm:120,progressionBlocks:[block]});
 });
}

/** Synthetic data only. Loaded by App solely in fixture-enabled browser builds. */
export function p104Ideas(long=false,text=false):SongIdea[]{
 const variant=new URLSearchParams(globalThis.location?.search??'').get('p104');
 if(variant==='none')return [];
 if(variant==='vault14')return measuredIdeas(14,VAULT14_FOLDER,'14件');
 if(variant==='vault60')return measuredIdeas(60,VAULT60_FOLDER,'60件').map((idea,index)=>{
  if(index>=10)return idea;
  const blocks=idea.progressionBlocks!.map(block=>{const copy={...block};delete copy.folderId;return copy;});
  return {...idea,progressionBlocks:blocks};
 });
 if(variant==='lengths')return lengthIdeas();
 if(variant==='deck-d'||variant==='deck-d-empty')return deckDIdeas();
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='gaps')return [gapIdea()];
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='judge')return dojoJudgeIdeas();
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='judge-mixed')return dojoJudgeIdeas(14,'mixed');
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='judge-generated')return dojoJudgeIdeas(14,false);
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='judge-long')return dojoJudgeIdeas(66);
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='dojo-long')return dojoLongIdeas();
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='theme')return p12ThemeIdeas();
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='vault')return vaultIdeas();
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='many')return manyIdeas();
 const labels=['C','F','G','Am'];
 const b:SavedProgressionBlock={id:'10400000-0000-4000-8000-000000000001',summaryText:'C - F - G - Am',startBar:long?1:25,endBar:long?70:32,lengthBars:long?70:8,timeSignature:'4/4',bpm:240,detectedKey:'C major',tags:['public-fixture'],memo:long?'区切り1（1〜70小節）; 長い進行':'ambiguous-bass; 区切り7（25〜32小節）; 自由メモ',capturedAt:'2026-10-04T00:00:00.000Z',analyzerVersion:'synthetic',sourceFingerprint:'p104-public-source',userVerified:true,
 chords:Array.from({length:long?70:8},(_,i)=>{const chord=parseChordLabel(labels[i%4]!)!;const pitches=[[48,60,64,67],[53,60,65,69],[43,59,62,67],[45,60,64,69]][i%4]!;return {eventId:`p104-${i}`,bar:(long?1:25)+i,beat:1,durationBeats:4,chord,confidence:1,alternatives:[{chord:parseChordLabel('Dm7')!,confidence:0.8}],warnings:[],voicingMemory:{sourceVoicing:{schemaVersion:1,source:'midi-extracted',representation:'simultaneous-voicing',midiNotes:pitches,bassNote:pitches[0],capturedForChordKey:normalizedChordKey(chord),userVerified:true},playbackChoice:'SOURCE'}};})};
 if(text){const data=extendedTextSaveData(parseExtendedTextProgression('| C % | F | G | Am |'));Object.assign(b,{chords:data.chords.map((card,i)=>({...card,eventId:`p104-${i}`})),textSource:data.textSource,sourceStartBeat:0,sourceEndBeat:data.scoreLengthBeats,startBar:1,endBar:4,lengthBars:4,memo:'区切り1（1〜4小節）; 合成テキスト'});}
 const second:SavedProgressionBlock={...b,id:'10400000-0000-4000-8000-000000000002',memo:'区切り8（33〜40小節）; 第二進行',startBar:33,endBar:40,lengthBars:8,chords:b.chords.slice(0,8).map((c,i)=>({...c,eventId:`other-${i}`,bar:33+i}))};
 const idea=makeIdea({id:'10400000-0000-4000-8000-000000000003',title:'P10.4 合成曲',key:'C major',bpm:240,progressionBlocks:[b,second]});
 if(new URLSearchParams(globalThis.location?.search??'').get('p104')==='renamed'){idea.title='P10.4 改名した合成曲';idea.progressionBlocks![0]!.memo='改名した進行（25〜32小節）; 自由メモ';}
 return [idea];
}
