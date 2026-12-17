import {NAMES} from '../../domain/chordDojo/recipes';
import type {ItemRecord} from '../../domain/chordDojo/store';
import {keyDisplay} from './presentation';
import {displayChordLabel} from '../../ui/chordText';
import {HoverTip} from '../../components/ui/HoverTip';
/** `only`: show just these keys (a progression practised in six keys shows six). The 12-key table is the default. */
export function DojoKeyGrid({record,limit,current,only,variant='regular'}:{record?:ItemRecord;limit:number;current?:number;only?:readonly number[];variant?:'regular'|'catalog'|'result'}){
 if(variant==='result')return <DojoResultKeyRail roots={only} current={current} status={root=>{
  const d=keyDisplay(record,root,limit);
  const label=d.state==='fast'?'速く弾けた':d.state==='slow'?'遅かった':d.state==='self'?'自分で判定':'まだ';
  return {kind:d.state,label:label+(d.seconds===undefined?'':` ${d.seconds.toFixed(1)}秒`)};
 }}/>;
 const catalog=variant==='catalog';
 return <><div className="dojo-keys" aria-label={only?`${only.length}キー`:'12キー'} data-keys={only?only.length:12} data-key-layout={catalog?"catalog":undefined}>{NAMES.map((name,root)=>{if(only&&!only.includes(root))return null;const d=keyDisplay(record,root,limit);const label=d.state==='fast'?'速く弾けた':d.state==='slow'?'遅かった':d.state==='self'?'自分で判定':'まだ';const description=`${name} ${label}${d.seconds===undefined?'':` ${d.seconds.toFixed(1)}秒`}${root===current?' 現在':''}`;return <div key={root} className={catalog?"dojo-key-status lv-tip-host":"dojo-key-status"} data-key-root={root} data-state={d.state} data-current={root===current||undefined} aria-current={root===current?'step':undefined} aria-label={description} ><span>{name}</span>{catalog?<HoverTip>{description}</HoverTip>:null}{catalog&&d.seconds===undefined&&d.state!=='self'?null:<small>{d.seconds===undefined?d.state==='self'?'自己':'—':`${d.seconds.toFixed(1)}s`}</small>}</div>;})}</div>{!catalog?<DojoKeyLegend/>:null}</>;
}

export function DojoKeyLegend({showSelf=false}:{showSelf?:boolean}){
 return <div className="dojo-key-legend"><span><i data-state="fast"/>速く弾けた</span><span><i data-state="slow"/>遅かった</span>{showSelf?<span><i data-state="self"/>自分で判定</span>:null}<span><i data-state="pending"/>まだ</span></div>;
}

/** Quiet chromatic rail for results. Status is supplied by the real history/session; display labels never alter keys. */
export function DojoResultKeyRail({roots,current,status}:{roots?:readonly number[];current?:number;status:(root:number)=>{kind:string;label:string}}){
 return <ol className="dojo-result-key-rail" aria-label={`${roots?.length??12}キーの記録`} style={{gridTemplateColumns:`repeat(${roots?.length??12},minmax(0,1fr))`}}>
  {NAMES.map((name,root)=>{
   if(roots&&!roots.includes(root))return null;
   const {kind,label}=status(root),shown=displayChordLabel(name),description=`${shown}：${label}${root===current?'・練習したキー':''}`;
   return <li key={root} className="dojo-key-status lv-tip-host" data-key-root={root} data-state={kind} data-current={root===current||undefined} aria-current={root===current?'true':undefined}>
    {shown}<span className="sr-only">：{label}</span><HoverTip>{description}</HoverTip>
   </li>;
  })}
 </ol>;
}
