import {createStore} from 'zustand/vanilla';
import {DEFAULT_PREFS,MAJOR_KEYS,QUICK_SECS,RANDOM_KEY,type QuickMode,type QuickPrefs} from './quickModel';

/**
 * The settings of each mode and the 自己ベスト of each condition. Kept apart from the Dojo document (a `.strict()`
 * schema an older app must still read), so a quick round never changes a shape, a lesson or a speed record.
 * A broken or missing value falls back to the default, field by field.
 */
const STORAGE_KEY='harmodeck:quick-practice:v1';
export interface QuickSaved{readonly prefs:QuickPrefs;readonly best:Readonly<Record<string,number>>}

const oneOf=<T,>(value:unknown,list:readonly T[],fallback:T):T=>list.includes(value as T)?value as T:fallback;
export function parseQuickSaved(text:string|null):QuickSaved{
 let raw:{prefs?:{chord?:Record<string,unknown>;read?:Record<string,unknown>};best?:Record<string,unknown>}={};
 try{const value=text?JSON.parse(text):undefined;if(value&&typeof value==='object')raw=value;}catch{/* the defaults */}
 const c=raw.prefs?.chord??{},r=raw.prefs?.read??{},d=DEFAULT_PREFS;
 const keys=[...MAJOR_KEYS.keys(),RANDOM_KEY];
 const best:Record<string,number>={};
 for(const [k,v] of Object.entries(raw.best??{}))if(typeof v==='number'&&Number.isInteger(v)&&v>0)best[k]=v;
 return {prefs:{
  chord:{secs:oneOf(c.secs,QUICK_SECS,d.chord.secs),level:oneOf(c.level,[0,1,2] as const,d.chord.level),playPrompt:c.playPrompt===true},
  read:{secs:oneOf(r.secs,QUICK_SECS,d.read.secs),level:oneOf(r.level,[0,1,2] as const,d.read.level),staff:oneOf(r.staff,[0,1,2] as const,d.read.staff),key:oneOf(r.key,keys,d.read.key)},
 },best};
}
function load():QuickSaved{try{return parseQuickSaved(window.localStorage.getItem(STORAGE_KEY));}catch{return parseQuickSaved(null);}}
function persist(value:QuickSaved){try{window.localStorage.setItem(STORAGE_KEY,JSON.stringify(value));}catch{/* the session keeps working without storage */}}

export const quickStore=createStore<QuickSaved&{
 setPrefs:(mode:QuickMode,next:QuickPrefs[QuickMode])=>void;
 recordBest:(key:string,correct:number)=>boolean;
}>((set,get)=>({
 ...(typeof window==='undefined'?parseQuickSaved(null):load()),
 setPrefs:(mode,next)=>{const prefs={...get().prefs,[mode]:next};set({prefs});persist({prefs,best:get().best});},
 /** True when this round is a new best for its condition. */
 recordBest:(key,correct)=>{const old=get().best[key]??0;if(correct<=old)return false;const best={...get().best,[key]:correct};set({best});persist({prefs:get().prefs,best});return true;},
}));
