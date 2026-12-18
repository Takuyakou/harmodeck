import type {CSSProperties} from 'react';
import {black,name} from '../../../features/song-practice/Engraving';

/** PC keys from the A key up (the A key is `base`): white A S D F G H J K L ;, black W E T Y U O P. */
export const PC_KEYS='awsedftgyhujkolp;';
export const pcKeyNote=(key:string,base:number)=>{const i=PC_KEYS.indexOf(key.toLowerCase());return i<0?undefined:base+i;};

/**
 * The quick practice's on-screen keyboard: three octaves from an octave under the A key. A click sounds and plays
 * the key like any other input; `held` shows what is down (MIDI, PC keys and the mouse), `hint` the keys of the
 * hint, `wrong` the last wrong key. Keys are not tab stops (the PC keys and MIDI are the keyboard's own way in).
 */
export function QuickKeyboard({base,held,hint,wrong,onPress,onRelease}:{
 readonly base:number;readonly held:ReadonlySet<number>;readonly hint:readonly number[];readonly wrong?:number;
 readonly onPress:(midi:number)=>void;readonly onRelease:(midi:number)=>void;
}){
 const low=base-12,keys=Array.from({length:36},(_,i)=>low+i),whites=keys.filter(k=>!black(k)).length;
 let white=0;
 return <div className="dojo-quick-piano" style={{'--whites':whites} as CSSProperties} aria-label="画面鍵盤">
  {keys.map(k=>{
   const isBlack=black(k),x=isBlack?white:white++,letter=PC_KEYS[k-base];
   return <button key={k} type="button" tabIndex={-1} data-note={k} className="dojo-quick-key" data-black={isBlack||undefined}
    data-held={held.has(k)||undefined} data-hint={hint.includes(k)||undefined} data-wrong={wrong===k||undefined}
    aria-label={name(k)} style={{'--x':x} as CSSProperties}
    onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);onPress(k);}}
    onPointerUp={()=>onRelease(k)} onLostPointerCapture={()=>onRelease(k)}>
    <span>{letter?letter.toUpperCase():k%12===0?name(k):''}</span>
   </button>;
  })}
 </div>;
}
