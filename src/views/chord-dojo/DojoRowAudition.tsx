import {Square,Volume2} from 'lucide-react';
import {HoverTip} from '../../components/ui';

export function DojoRowAudition({title,active,onPress}:{title:string;active:boolean;onPress:()=>void}){
 const Icon=active?Square:Volume2;
 return <button type="button" className="dojo-listen-row lv-tip-host" aria-label={`${title}を試聴`}
  aria-pressed={active} data-testid="dojo-listen-row" onClick={onPress}>
  <Icon size={14} aria-hidden="true"/>
  <HoverTip end>{active?'再生を止める':'試聴'}</HoverTip>
 </button>;
}
