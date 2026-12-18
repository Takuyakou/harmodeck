import {Clef,MeterDigit,Sign} from '../../../features/song-practice/Engraving';
import {SIGNATURE_STEPS} from '../GrandStaff';
import {FIFTHS,type ReadQuestion} from './quickModel';

/**
 * 譜読み's staff, drawn with Song Practice's engraving glyphs (clefs, signs, the 4/4 digits). A note's place, the
 * key signature and the answer all come from the question's written pitches (`step`), never from the MIDI number,
 * so B♭3 sits on the B line and E♯4 on the E space. A phrase is two 4/4 bars; a staff that rests in a bar shows a
 * rest. `index` is the position being played: the ones before it are solved and stay on the page.
 */
const TREBLE_MIDDLE=34,BASS_MIDDLE=22; // B4 and D3: the middle line of each staff
const yOf=(step:number,treble:boolean)=>((treble?TREBLE_MIDDLE:BASS_MIDDLE)-step)*6;
export function ReadingStaff({q,index=0,done=false,held=[],wrong=false,mini=false,label='譜読みの課題'}:{
 readonly q:ReadQuestion;readonly index?:number;readonly done?:boolean;readonly held?:readonly number[];readonly wrong?:boolean;readonly mini?:boolean;readonly label?:string;
}){
 const phrase=q.positions.length>1,grand=q.staff===0;
 const rows=grand?[true,false]:[q.staff!==2];
 const rowY=(treble:boolean)=>grand?(treble?64:176):72;
 const fifths=FIFTHS[q.key]??0,signs=Math.abs(fifths);
 const w=phrase?980:520,h=grand?240:146;
 const left=grand?22:10,clefX=left+8,sigX=left+62,meterX=sigX+signs*13+18;
 const start=meterX+(phrase?24:6),right=w-12,mid=phrase?(start+right)/2:right;
 const xAt=(i:number)=>phrase?(i<4?start:mid)+((i%4)+.5)*((mid-start)/4):(start+right)/2;
 const top=rowY(rows[0]!)-24,bottom=rowY(rows[rows.length-1]!)+24;
 return <svg className="dojo-quick-staff" data-mini={mini||undefined} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} fill="currentColor">
  {rows.map(treble=>{const y=rowY(treble);return <g key={String(treble)} transform={`translate(0 ${y})`} data-staff={treble?'treble':'bass'}>
   {[0,1,2,3,4].map(j=><path key={j} d={`M${left} ${j*12-24}H${right}`} stroke="currentColor" strokeWidth="1.2"/>)}
   <g transform={`translate(${clefX} -50)`}><Clef bass={!treble}/></g>
   {(fifths>0?SIGNATURE_STEPS.sharp:SIGNATURE_STEPS.flat)[treble?'treble':'bass'].slice(0,signs).map(([octave,letter],i)=>
    <g key={i} className="dojo-quick-signature" transform={`translate(${sigX+i*13} ${yOf(octave!*7+letter!,treble)})`}><Sign flat={fifths<0}/></g>)}
   {phrase?<g><MeterDigit x={meterX} y={0} value={4}/><MeterDigit x={meterX} y={24} value={4}/></g>:null}
   {phrase?[0,1].filter(bar=>!q.positions.slice(bar*4,bar*4+4).some(p=>p.treble===treble)).map(bar=>
    <rect key={bar} className="dojo-quick-rest" x={(bar?(mid+right)/2:(start+mid)/2)-10} y={-12} width={20} height={6}/>):null}
  </g>;})}
  <g stroke="currentColor" strokeWidth="1.6">
   <path d={`M${left} ${top}V${bottom}`}/>
   {phrase?<path d={`M${mid} ${top}V${bottom}`}/>:null}
   <path d={`M${right-6} ${top}V${bottom}`}/><path d={`M${right-1} ${top}V${bottom}`} strokeWidth="4"/>
  </g>
  {grand?<path transform={`translate(${left-6} ${top}) scale(.9 ${(bottom-top)/160})`} d="M14 0C-6 24 26 68 3 80C26 92-6 136 14 160C2 130 30 92 6 80C30 68 2 30 14 0Z"/>:null}
  {!mini&&!done?<g className="dojo-quick-pointer" style={{transform:`translateX(${xAt(Math.min(index,q.positions.length-1))}px)`}} aria-hidden="true">
   <rect x={-22} y={top-20} width={44} height={bottom-top+40} rx={6}/>
   <path d={`M-5 ${top-28}h10l-5 6z`}/>
  </g>:null}
  {q.positions.map((p,i)=>{
   const ys=p.notes.map(n=>rowY(p.treble)+yOf(n.step,p.treble)),center=rowY(p.treble);
   const up=ys.reduce((a,b)=>a+b,0)/ys.length>center,x=xAt(i);
   const state=done||i<index?'solved':i===index&&!mini?(wrong?'wrong':'current'):'next';
   const ledgers=new Set<number>();
   for(const y of ys){for(let l=center+36;l<=y;l+=12)ledgers.add(l);for(let l=center-36;l>=y;l-=12)ledgers.add(l);}
   return <g key={i} className="dojo-quick-note" data-state={state} data-pos={i} transform={`translate(${x} 0)`}>
    <title>{p.notes.map(n=>n.name).join(' · ')}</title>
    {[...ledgers].map(l=><path key={l} d={`M-13 ${l}h26`} stroke="currentColor" strokeWidth="1.6"/>)}
    {ys.map((y,k)=>{const second=k>0&&Math.abs(y-ys[k-1]!)<=6;return <ellipse key={k} cx={second?(up?14:-14):0} cy={y} rx="8.6" ry="5.8" transform={`rotate(-21 ${second?(up?14:-14):0} ${y})`} data-held={state==='current'&&held.includes(p.notes[k]!.midi)||undefined}/>;})}
    <path d={up?`M7.6 ${Math.max(...ys)}V${Math.min(...ys)-35}`:`M-7.6 ${Math.min(...ys)}V${Math.max(...ys)+35}`} stroke="currentColor" strokeWidth="1.8"/>
    {state==='solved'||state==='wrong'?<text className="dojo-quick-grade" y={rowY(p.treble)+(p.treble&&grand?52:44)} textAnchor="middle" aria-label={state==='solved'?'正解':'ミス'}>{state==='solved'?'✓':'×'}</text>:null}
   </g>;
  })}
 </svg>;
}
