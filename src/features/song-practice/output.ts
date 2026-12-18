import * as Tone from "tone";
import { getAppBus } from "../../audio/audioBuses";
import { audibleDelaySecondsFor, immediateAudioTime } from "../../audio/audibleClock";
import { toneGainFor, toneLayerFor, type PreviewSound } from "../../audio/chordPreview";
import { loadMonitorSampleBank } from "../../audio/monitorLevel";
import type { Output } from "./Session";

type Voice = { stop:()=>void; release:()=>void };

/** A cancellable bank of score and PC-key voices. Hardware MIDI already has
 * its own monitor in the shell. Nothing is sent to its input or destination. */
export class SongOutput implements Output {
  private generation=0;
  private active=new Set<Voice>();
  private keys=new Map<number,Voice>();
  private keyTokens=new Map<number,symbol>();
  private bank;
  private samplesReady=false;
  private failed=false;
  private running=false;
  private waking?:Promise<boolean>;
  private clickVoice?:Tone.Synth;
  constructor(private sound:PreviewSound, private onError:()=>void, private onReady?:()=>void) {
    this.bank=this.load();
  }
  private load() {
    this.failed=false;
    return loadMonitorSampleBank(this.sound).then(bank=>{
      if(!bank.size || [...bank.values()].some(layer=>!layer.size)) throw new Error("empty sample bank");
      this.samplesReady=true;
      return bank;
    }).catch(()=>{this.failed=true; this.onError();return undefined;});
  }
  unlock() {
    if(this.running||this.waking)return;
    this.waking=Tone.start().then(()=>{this.running=true; return true;},()=>{
      this.onError();return false;
    }).finally(()=>{this.waking=undefined;});
  }
  ready() {
    if(this.samplesReady&&this.running)return;
    if(this.failed)this.bank=this.load();
    this.unlock();
    const generation=this.generation;
    return Promise.all([this.bank,this.waking??this.running]).then(([bank,enabled])=>{
      if(this.generation!==generation || !bank || !enabled)return false;
      this.onReady?.();
      return true;
    });
  }
  private async schedule(k:number, seconds:number, velocity:number, delay:number, held=false) {
    const generation=this.generation;
    const keyToken=Symbol();
    if(held)this.keyTokens.set(k,keyToken);
    const now=immediateAudioTime();
    const when=now+Math.max(0,delay-audibleDelaySecondsFor(now));
    const bank=await this.bank;
    if(!bank||generation!==this.generation) return;
    // A key-up or a fresh attack can arrive before the shared bank is ready.
    if(held ? this.keyTokens.get(k)!==keyToken : immediateAudioTime()-when>.08) return;
    const layer=this.sound==="piano"?0:toneLayerFor(velocity);
    const samples=bank.get(layer);
    if(!samples?.size) return;
    const base=Array.from(samples.keys()).reduce((a,b)=>Math.abs(a-k)<=Math.abs(b-k)?a:b);
    const src=new Tone.ToneBufferSource({
      url:samples.get(base),playbackRate:2**((k-base)/12),fadeOut:.15,
    }).connect(getAppBus());
    const voice:Voice={
      stop:()=>{src.fadeOut=.014;src.stop(immediateAudioTime());},
      release:()=>src.stop(immediateAudioTime()),
    };
    src.onended=()=>{
      if(this.keys.get(k)===voice) this.keys.delete(k);
      this.active.delete(voice);
      src.dispose();
    };
    this.active.add(voice);
    if(held) this.keys.set(k,voice);
    const gain=this.sound==="piano" ? velocity:toneGainFor(velocity,layer);
    src.start(Math.max(when,immediateAudioTime()),0,held?undefined:Math.max(.05,seconds),gain*.78);
  }
  note(k:number, seconds:number, volume:number, delay:number) {
    void this.schedule(k,seconds,volume,delay).catch(this.onError);
  }
  key(k:number, down:boolean) {
    if(down) {
      this.unlock();
      void this.schedule(k,0,.7,0,true).catch(this.onError);
    } else {
      this.keyTokens.delete(k);
      this.keys.get(k)?.release();
      this.keys.delete(k);
    }
  }
  private lastClickAt=-Infinity;
  click(accent:boolean, delay:number) {
    const click=this.clickVoice??=new Tone.Synth({volume:-18,envelope:{attack:.001,decay:.04,sustain:0,release:.01},
      oscillator:{type:"sine"}}).connect(getAppBus());
    const t=immediateAudioTime();
    // V5.0.1 review D2-H02: one monophonic voice throws on a start time that is not later than the last.
    const at=Math.max(t+Math.max(0,delay-audibleDelaySecondsFor(t)),this.lastClickAt+.001);
    this.lastClickAt=at;
    click.triggerAttackRelease(accent?1350:860,.04,at);
  }
  stop() {
    this.generation++;
    this.clickVoice?.dispose();
    this.clickVoice=undefined;
    // V5.0.1 review D2-M01: one voice that never started must not leave the others sounding.
    for(const voice of this.active){try{voice.stop();}catch{/* never started */}}
    this.active.clear();
    this.keys.clear();
    this.keyTokens.clear();
  }
}
