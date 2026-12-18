/**
 * P12.4-01: where each Chord Dojo screen sits, so that "back" is one rule: the place one level up.
 * The label of the back button is derived from here too (never written by hand on a screen).
 */
export type DojoChoice='shape'|'voicing'|'saved-progressions'|'builtin-progressions'|'voicing-drill';
export const CHOICE_NAMES:Record<DojoChoice,string>={shape:'型の一覧',voicing:'登録した音','saved-progressions':'自分の進行','builtin-progressions':'定番の進行','voicing-drill':'ボイシングドリル'};
/** The top of Chord Dojo. It has no back button: the app's sidebar is how you leave it. */
export const HOME_NAME='今日の練習';
export const HOME_BACK_LABEL='Chord Dojo';
export type DojoPlace=
 |{screen:'home'|'master251'|'endless'|'ear'|'original'}
 /** P27-01: the Harmony Lab map (the one list the home card opens). */
 |{screen:'harmony-lab'}
 /** P27-01: one drill of the Harmony Lab; `drillId` is the stable id, never the display name. */
 |{screen:'harmony-lab-unit';unitId:string;drillId:string}
 /** P27-01: the 5度圏 warm-up; without a key the screen picks today's recommendation. */
 |{screen:'harmony-lab-cof';key?:number}
 /** V440: the 10-triad warm-up; without a key the screen picks today's recommendation. */
 |{screen:'harmony-lab-ten';key?:number}
 /** V440-U2: the 24-key loop; without a key the screen starts at C. */
 |{screen:'harmony-lab-loop';key?:number}
 /** `from`: the list a practice was opened from (its result goes back to that list too). */
 |{screen:'finish';from?:DojoChoice}
 |{screen:'choose';choose:DojoChoice}
 /** P19: the practice of one set of the voicing drill. */
 |{screen:'voicing-drill';setId:string}
 /** `from` is the list the practice was opened from; without it the practice belongs to today's plan. */
 |{screen:'practice';from?:DojoChoice}
 /** v5.1: クイック練習 (コード即応 / 譜読み), opened from the home's two rows. */
 |{screen:'quick';mode:'chord'|'read'};
export interface DojoParent{place:DojoPlace;label:string}
const HOME:DojoParent={place:{screen:'home'},label:HOME_BACK_LABEL};
const HARMONY_LAB:DojoParent={place:{screen:'harmony-lab'},label:'和声ラボ'};
/** v5.1: 登録した音 is opened from 自分の進行 now (the home has the quick practice in its place). */
const choiceParent=(choice:DojoChoice):DojoParent=>choice==='voicing'?{place:{screen:'choose',choose:'saved-progressions'},label:CHOICE_NAMES['saved-progressions']}:HOME;
export function parentOf(place:DojoPlace):DojoParent|undefined{
 switch(place.screen){
  case 'home':return undefined;
  case 'choose':return choiceParent(place.choose);
  case 'master251':case 'ear':case 'quick':return HOME;
  case 'harmony-lab':return HOME;
  case 'harmony-lab-unit':return HARMONY_LAB;
  case 'harmony-lab-cof':case 'harmony-lab-ten':case 'harmony-lab-loop':return HOME;
  case 'finish':return place.from?{place:{screen:'choose',choose:place.from},label:CHOICE_NAMES[place.from]}:HOME;
  case 'endless':case 'original':return {place:{screen:'choose',choose:'builtin-progressions'},label:CHOICE_NAMES['builtin-progressions']};
  case 'voicing-drill':return {place:{screen:'choose',choose:'voicing-drill'},label:CHOICE_NAMES['voicing-drill']};
  case 'practice':return place.from?{place:{screen:'choose',choose:place.from},label:CHOICE_NAMES[place.from]}:HOME;
 }
}
/** Stable id of a place, for remembering which control opened it. */
export const placeKey=(place:DojoPlace,endlessId?:string)=>{
 switch(place.screen){
  case 'choose':return `choose:${place.choose}`;
  case 'endless':return `endless:${endlessId??''}`;
  case 'original':return `original:${endlessId??''}`;
  case 'voicing-drill':return `voicing-drill:${place.setId}`;
  case 'harmony-lab-unit':return `harmony-lab-unit:${place.unitId}:${place.drillId}`;
  case 'harmony-lab-cof':return `harmony-lab-cof:${place.key??''}`;
  case 'harmony-lab-ten':return `harmony-lab-ten:${place.key??''}`;
  case 'harmony-lab-loop':return `harmony-lab-loop:${place.key??''}`;
  case 'harmony-lab':return 'harmony-lab';
  case 'quick':return `quick:${place.mode}`;
  default:return place.screen;
 }
};
