import {createMidiInputPianoMonitor,type MidiInputPianoMonitor} from '../../audio/midiInputPianoMonitor';
import {claimMidiMonitor} from '../../audio/midiMonitorClaims';
import {createMidiMonitorFeed,feedMidiMonitorSoundEvents,resetMidiMonitorFeed} from '../../audio/midiMonitorFeed';
import {defaultLiveMidiStore} from '../../liveMidi/defaultLiveMidiStore';
import {hasMidiInput} from '../../liveMidi/hasMidiInput';
import type {LiveMidiStoreState} from '../../liveMidi/liveMidiStore';
import type {StoreApi} from 'zustand/vanilla';
import {soundingNotes} from '../../domain/liveMidi';

export {hasMidiInput as hasDojoMidiInput} from '../../liveMidi/hasMidiInput';

/** Fixture builds only: counts the monitors alive now, so a test can see that there is never more than one (P14 §7). */
function trackMonitor(delta:number){if(typeof window==='undefined')return;const w=window as typeof window&{__dojoMonitorCount?:number};if(typeof w.__dojoMonitorCount==='number')w.__dojoMonitorCount+=delta;}
/** Fixture builds only: the notes last handed to the monitor (VL-13 A: the same fixture input can prove the sound reaches it). */
function trackNotes(notes:readonly number[]){if(typeof window==='undefined')return;const w=window as typeof window&{__dojoMonitorNotes?:number[];__dojoMonitorCount?:number};if(typeof w.__dojoMonitorCount==='number')w.__dojoMonitorNotes=[...notes];}

/**
 * One warm monitor per input session. Muting never forwards preview audio to MIDI.
 * V430-FIX3 §2: while this monitor is alive it claims the keyboard sound, so the app-wide monitor
 * (`globalMidiMonitor`) stays quiet and the same key never sounds twice.
 * V431j: the monitor is fed the store's batch sound events, so a fast press-and-release still sounds and the
 * expressed velocity reaches the instrument.
 */
export function startDojoPianoInput(onState:(state:'ready'|'error')=>void,store:Pick<StoreApi<LiveMidiStoreState>,'getState'|'subscribe'>=defaultLiveMidiStore,createMonitor:()=>Promise<MidiInputPianoMonitor>=()=>createMidiInputPianoMonitor({onScheduled:(receivedAtMs)=>defaultLiveMidiStore.getState().recordAudioScheduled(receivedAtMs)}),initialMuted=false){
 let closed=false,monitor:MidiInputPianoMonitor|undefined,muted=initialMuted;
 const device=store.getState().selected?.backendId;
 const feed=createMidiMonitorFeed(store.getState().notes);
 let lastEvents=store.getState().soundEvents;
 const releaseClaim=claimMidiMonitor();
 const reset=()=>{if(closed)return;monitor?.stop();trackNotes([]);resetMidiMonitorFeed(feed,store.getState().notes);lastEvents=store.getState().soundEvents;};
 const sync=()=>{
  if(!monitor||closed)return;const s=store.getState();
  if(!hasMidiInput(s)||s.selected?.backendId!==device){monitor.stop();trackNotes([]);resetMidiMonitorFeed(feed,s.notes);lastEvents=s.soundEvents;return;}
  if(muted){monitor.stop();trackNotes([]);lastEvents=s.soundEvents;return;}
  if(s.soundEvents!==lastEvents){
   lastEvents=s.soundEvents;
   feedMidiMonitorSoundEvents(feed,s.soundEvents,monitor);
   trackNotes(soundingNotes(s.notes).filter(note=>!feed.suppressed.has(note)));
  }
 };
 const unsubscribe=store.subscribe(sync);
 void createMonitor().then(m=>{if(closed){m.dispose();return;}monitor=m;trackMonitor(1);sync();onState('ready');},()=>{if(!closed)onState('error');});
 const close=()=>{if(closed)return;closed=true;unsubscribe();if(monitor)trackMonitor(-1);monitor?.dispose();monitor=undefined;trackNotes([]);releaseClaim();};
 return Object.assign(close,{reset,setMuted:(value:boolean)=>{if(value===muted)return;muted=value;reset();sync();}});
}
