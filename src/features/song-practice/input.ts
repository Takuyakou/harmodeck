import { defaultLiveMidiStore } from "../../liveMidi/defaultLiveMidiStore";
import { hasMidiInput } from "../../liveMidi/hasMidiInput";
import { liveMidiService } from "../../liveMidi/liveMidiService";
import type { Session } from "./Session";

// The bridge timestamps receipt in epoch milliseconds. Convert once, preserving
// spacing inside a batch. timestampMs is device-relative, never a wall clock.
export function receivedTime(at:number|undefined, now:number, epoch:number) {
  return at===undefined || !Number.isFinite(at) ? now : Math.min(now,now+at-epoch);
}

export function observeKeyboard(s:Session, blocked:()=>boolean, refresh:()=>void) {
  const held=new Set<number>();
  const isHeld=(k:number)=>[...held].some(id=>id%128===k);
  const disconnect=defaultLiveMidiStore.subscribe((state,last)=>{
    if(hasMidiInput(last)&&(!hasMidiInput(state)||last.selected?.backendId!==state.selected?.backendId)){
      held.clear();
      if(s.busy) s.stop("MIDI接続が切れました。接続してから再開できます");
      else { s.held.clear(); s.pcKeys.clear(); s.output.stop(); }
      refresh();
    }
  });
  // Consume physical releases even under CC64. The existing monitor takes
  // care of pedal sustain; sounding pitches are not additional attacks.
  const remove=liveMidiService.subscribeBatches(batch=>{
    if(!hasMidiInput(defaultLiveMidiStore.getState())) return;
    const now=performance.now(), epoch=Date.now();
    for(const event of batch.events) {
      const kind=event.status&0xf0,k=event.data1;
      // Rust supplies the channel separately from the status high nibble.
      const channel=event.channel??(event.status&15);
      const id=channel*128+k;
      if(kind===144&&event.data2>0) {
        if (!blocked()&&!isHeld(k)) s.down(k,receivedTime(event.receivedAtMs,now,epoch));
        held.add(id);
      } else if(kind===128||kind===144) {
        held.delete(id);
        if(!isHeld(k))s.held.delete(k);
      } else if(kind===176&&(k===120||k===123)) {
        for(const physical of held) if(Math.floor(physical/128)===channel){
          held.delete(physical);
          if(!isHeld(physical%128))s.held.delete(physical%128);
        }
      }
    }
    refresh();
  });
  return ()=>{disconnect();remove();held.clear();};
}
