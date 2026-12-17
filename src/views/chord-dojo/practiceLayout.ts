import {useEffect,useState,type CSSProperties} from 'react';
import {keyboardKeyHeight} from '../ear-practice/earKeyboardHeight';

/**
 * How the practice screens of 定番の進行 (A the standard progressions, B their random key, C Original Practice, D Jazz Progressions) are laid
 * out for the room they have (the practice area, in pixels): the same rows for all of them.
 * - `compact`: the usual small-window arrangement (what 1280×720 and 1366×768 have): everything in a short stack, what a progression
 *   teaches (Jazz) in the caption of the staff.
 * - `stacked`: a taller window (any width: one column from the top: the row of settings, the cards, the seek bar, the message and the
 *   buttons, what the progression teaches): the group is larger (up to 1.4 times), what the progression teaches is under the message
 *   (two lines, the rest behind 「続き」), the staff and the keyboard grow.
 * Under the keyboard there is always a free strip (`safe`), so that the keyboard does not touch the bottom of the window or the taskbar.
 */
export type PracticeLayoutKind='compact'|'stacked';
export interface PracticeLayout{
  kind:PracticeLayoutKind;
  /** The height of the staff row (px). */
  staff:number;
  /** How high the keys are drawn (px) and how much larger their marks are. */
  keyHeight:number;
  markScale:number;
  /** How much larger the text and the cards are than at the smallest size (1 = as small). */
  scale:number;
  /** The free strip under the keyboard (px). It is taken from the room of the staff, never from the cards, the fingers or the keys. */
  safe:number;
}
/** What the practice area has above the cards (its head row), below the staff and the keyboard, kept for the group of cards. */
const HEAD=42;
/** The line above the keys (the legend) and the room around the keys. */
const KEYBOARD_CHROME=40;
const CENTRE_MINIMUM=425;
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value));
/** The marks on the keys are a little larger even when the screen is small, so that the fingers can be read. */
export const PRACTICE_COMPACT:PracticeLayout={kind:'compact',staff:210,keyHeight:128,markScale:1.4,scale:1,safe:16};

/** `width`/`height`: the practice area. `whiteKeys`: the white keys of the keyboard of the progression on the screen. */
export function practiceLayout(width:number,height:number,whiteKeys:number,studioWing=false):PracticeLayout{
  if(!(width>=1000&&height>=780))return PRACTICE_COMPACT;
  const safe=24;
  const staff=clamp(Math.round(height*0.26),210,300);
  // In the wide R6 frame the staff sits beside the cards. Spend that freed row
  // on the keyboard, while avoiding a larger key bed where the stacked frame is used.
  const room=height-HEAD-(studioWing?0:staff)-CENTRE_MINIMUM-KEYBOARD_CHROME-safe;
  const keyHeight=Math.max(128,keyboardKeyHeight({width:width-32,whiteKeys,room,narrowWindow:false,...(studioWing?{least:Math.min(205,Math.max(128,room))}:{})}));
  return {kind:'stacked',staff,keyHeight,markScale:clamp(keyHeight/128,1.4,1.6),scale:Math.round(clamp(width/1048,1,1.4)*100)/100,safe};
}
export const practiceKeyboardChrome=KEYBOARD_CHROME;
/** The row of the settings grows with the screen only up to this (the cards and the text go on to 1.4): it has to stay on one line. */
export const PRACTICE_BAR_SCALE_MAX=1.15;

type Room={width:number;height:number};
/** A flip back within this time of the last flip, to the same room as before it, is a loop, not the window being resized. */
const FLIP_BACK_MS=500;
export interface RoomHold{room?:Room;flip?:{from:Room;kind:PracticeLayoutKind;at:number;back:number;held?:boolean}}
const same=(a:Room,b:Room)=>a.width===b.width&&a.height===b.height;
/**
 * V432-U1 U2: the room the layout is taken from, steadied. A layout that changes and then keeps changing back (each time within
 * FLIP_BACK_MS, between the same two rooms) changes back once; from the second time on it keeps the layout it has, as long as the
 * room stays one of those two sizes. A section that opens can no longer make the layout go back and forth; the window being
 * resized still changes it (there and back once, even quickly; any other size at any time).
 */
export function steadyRoom(hold:RoomHold,next:Room,whiteKeys:number,now:number):RoomHold{
  const {room,flip}=hold;
  if(room&&same(room,next))return hold;
  if(!room)return {room:next};
  if(flip?.held&&same(flip.from,next))return hold;
  const kind=practiceLayout(room.width,room.height,whiteKeys).kind,nextKind=practiceLayout(next.width,next.height,whiteKeys).kind;
  if(nextKind===kind)return {room:next};
  const back=flip&&flip.kind===nextKind&&now-flip.at<FLIP_BACK_MS&&same(flip.from,next)?flip.back+1:0;
  if(flip&&back>=2)return {room,flip:{...flip,held:true}};
  return {room:next,flip:{from:room,kind,at:now,back}};
}

/**
 * Measures the practice area (the element `ref` is given to) and says how it is laid out; `style` carries the numbers to the CSS
 * (`--pf-*`). Before the first measure the compact layout is used.
 * V432-U1 U2: the room does not follow what is in the screen. The width counts #main-content's scrollbar as room (a section that
 * opens makes the page scroll, and the scrollbar's 10px used to turn the layout compact, which made the page fit again, and back),
 * and the height is the area's own, which the frame's CSS fixes to the screen (`height:100%`); only the narrow frame (900px or
 * less) lets it grow with its content, and that is always compact.
 */
export function usePracticeLayout(whiteKeys:number,cards:number):{ref:(element:HTMLDivElement|null)=>void;layout:PracticeLayout;style:CSSProperties}{
  // A callback ref: the screen may put the area on the page later than its first render (A shows it only for a practice begun from the list).
  const [element,setElement]=useState<HTMLDivElement|null>(null);
  const [hold,setHold]=useState<RoomHold>({});
  useEffect(()=>{
    if(!element)return undefined;
    const main=element.closest<HTMLElement>('#main-content');
    const measure=()=>{
      const scrollbar=main?main.offsetWidth-main.clientWidth:0;
      const next={width:element.clientWidth+scrollbar,height:element.clientHeight};
      setHold(current=>steadyRoom(current,next,whiteKeys,performance.now()));
    };
    measure();
    if(typeof ResizeObserver==='undefined')return undefined;
    const observer=new ResizeObserver(measure);observer.observe(element);if(main)observer.observe(main);
    return()=>observer.disconnect();
  },[element,whiteKeys]);
  const {room}=hold;
  const studioWing=typeof window!=='undefined'&&typeof window.matchMedia==='function'&&
    window.matchMedia('(min-width: 1440px) and (min-height: 840px)').matches;
  const layout=room?practiceLayout(room.width,room.height,whiteKeys,studioWing):PRACTICE_COMPACT;
  const style={'--pf-staff':`${layout.staff}px`,'--pf-kb':`${layout.keyHeight+KEYBOARD_CHROME}px`,'--pf-safe':`${layout.safe}px`,'--pf-scale':layout.scale,'--pf-bar':Math.min(layout.scale,PRACTICE_BAR_SCALE_MAX),'--pf-cards':cards} as CSSProperties;
  return {ref:setElement,layout,style};
}
