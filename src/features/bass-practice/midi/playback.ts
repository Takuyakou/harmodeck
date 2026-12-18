import * as Tone from "tone";
import { getAppBus } from "../../../audio/audioBuses";
import { audibleOutputLatency } from "../../../audio/audibleClock";
import { createFreepatsBassInstrument, type BassPreviewInstrument } from "../application/freepatsBass";
import { createPreviewInstrument, type PreviewInstrument } from "../../../audio/chordPreview";
import type { MidiBassNote } from "./model";
export interface Backing {
  guide?: readonly MidiBassNote[];
  drums: readonly MidiBassNote[];
  repeat?: boolean;
  clickLevel: number;
}

export class MidiBassPlayback {
  private bass?:BassPreviewInstrument; private harmony?:PreviewInstrument; private click?:Tone.Synth;
  private scheduler?: ReturnType<typeof setInterval>;
  private kick?: Tone.MembraneSynth;
  private snare?: Tone.NoiseSynth;
  private hat?: Tone.NoiseSynth;
  private generation=0; private timer?:ReturnType<typeof setTimeout>; private raf?:number;
  async prepare() {const g=++this.generation;this.release();await Tone.start();const [bass,harmony]=await Promise.all([createFreepatsBassInstrument("finger"),createPreviewInstrument("electric-piano")]);if(g!==this.generation){bass.dispose();harmony.dispose();return false;}this.bass=bass;this.harmony=harmony;this.click=new Tone.Synth({oscillator:{type:"sine"},envelope:{attack:.001,decay:.03,sustain:0,release:.01}}).connect(getAppBus());this.click.volume.value=-20;return true;}
  /** Absolute audio origin; no global Transport ownership or meter mutation. */
  start(notes:readonly MidiBassNote[],accompaniment:readonly MidiBassNote[],bpm:number,lengthBeats:number,click:boolean,onBeat:(beat:number)=>void,onEnded:()=>void, additionalDelayMs=0, beatsPerBar=4, backing?:Backing) {
    const origin=Tone.now()+additionalDelayMs/1000, delayMs=Math.max(0,(origin-Tone.immediate())*1000),seconds=60/bpm,g=this.generation;const start=performance.now()+delayMs;
    // V431i: the lane moves when the note reaches the ear, not when it is handed to the graph. The returned
    // `delayMs` stays the recording offset (judgement must not move).
    const heardStart=start+audibleOutputLatency()*1000;
    if (backing) {
      // Schedule only the near future. All cycles share an audio-clock origin, including the loop seam.
      if (backing.drums.length) {
        this.kick = new Tone.MembraneSynth({volume:-12,pitchDecay:.035,octaves:4,envelope:{attack:.003,decay:.16,sustain:0,release:.04}}).connect(getAppBus());
        this.snare = new Tone.NoiseSynth({volume:-20,envelope:{attack:.003,decay:.12,sustain:0,release:.03}}).connect(getAppBus());
        this.hat = new Tone.NoiseSynth({volume:-28,envelope:{attack:.002,decay:.035,sustain:0,release:.02}}).connect(getAppBus());
      }
      const events = [
        ...notes.map(n => ({at:n.startBeat, play:(t:number) => this.bass?.triggerAttackRelease(Tone.Frequency(n.pitch,"midi").toNote(),n.durationBeats*seconds,t,n.velocity)})),
        ...accompaniment.map(n => ({at:n.startBeat, play:(t:number) => this.harmony?.triggerAttackRelease([Tone.Frequency(n.pitch,"midi").toNote()],n.durationBeats*seconds,t,n.velocity)})),
        ...backing.drums.map(n => ({at:n.startBeat, play:(t:number) => {
          if (n.pitch === 35 || n.pitch === 36) this.kick?.triggerAttackRelease("C1",.12,t,n.velocity);
          else if ([37,38,39,40].includes(n.pitch)) this.snare?.triggerAttackRelease(.08,t,n.velocity);
          else this.hat?.triggerAttackRelease(.04,t,n.velocity);
        }})),
      ].sort((a,b) => a.at - b.at);
      let cursor = 0, cycle = 0, pulse = 0;
      const enqueue = () => {
        if (g !== this.generation) return;
        const now = Tone.immediate(), until = (now + .32 - origin)/seconds;
        while (events.length && (cycle === 0 || backing.repeat)) {
          const event = events[cursor];
          const at = cycle * lengthBeats + event.at;
          if (at > until) break;
          if (origin + at*seconds >= now - .02) event.play(origin + at*seconds);
          if (++cursor === events.length) { cursor = 0; cycle++; }
        }
        while (click && pulse <= until && (backing.repeat || pulse < lengthBeats)) {
          if (origin + pulse*seconds >= now - .02) this.click?.triggerAttackRelease(pulse%beatsPerBar===0?"C6":"C5",.04,origin+pulse*seconds,.6*backing.clickLevel);
          pulse++;
        }
      };
      enqueue();
      this.scheduler = setInterval(enqueue, 70);
      const tick = () => {
        if (g !== this.generation) return;
        const beat = Math.max(0,(Tone.immediate()-origin-audibleOutputLatency())/seconds);
        if (!backing.repeat && beat >= lengthBeats) { this.stop(); onEnded(); return; }
        onBeat(beat % lengthBeats);
        if (g === this.generation) this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
      return delayMs;
    }
    for(const n of notes)this.bass?.triggerAttackRelease(Tone.Frequency(n.pitch,"midi").toNote(),n.durationBeats*seconds,origin+n.startBeat*seconds,n.velocity);
    for(const n of accompaniment)this.harmony?.triggerAttackRelease([Tone.Frequency(n.pitch,"midi").toNote()],n.durationBeats*seconds,origin+n.startBeat*seconds,n.velocity);
    if(click)for(let b=0;b<lengthBeats;b++)this.click?.triggerAttackRelease(b%beatsPerBar===0?"C6":"C5",.04,origin+b*seconds,.6);
    const tick=()=>{if(g!==this.generation)return;const beat=Math.max(0,(performance.now()-heardStart)/(seconds*1000));onBeat(Math.min(lengthBeats,beat));if(beat<lengthBeats)this.raf=requestAnimationFrame(tick);};this.raf=requestAnimationFrame(tick);
    this.timer=setTimeout(()=>{if(g!==this.generation)return;onEnded();this.stop();},lengthBeats*seconds*1000+delayMs);
    return delayMs;
  }
  /** P23-62: `beats` clicks before the take (a bar of the practice's meter); the first is accented. */
  countIn(bpm:number,beats=4) {const origin=Tone.now();for(let b=0;b<beats;b++)this.click?.triggerAttackRelease(b===0?"C6":"C5",.04,origin+b*60/bpm,.6);}
  stop(){this.generation++;this.release();}
  private release(){
    clearInterval(this.scheduler);
    this.scheduler = undefined;
    this.kick?.dispose(); this.hat?.dispose(); this.snare?.dispose();
    this.kick = this.hat = this.snare = undefined;
    if(this.timer)clearTimeout(this.timer);if(this.raf)cancelAnimationFrame(this.raf);this.timer=undefined;this.raf=undefined;this.bass?.releaseAll();this.bass?.dispose();this.harmony?.releaseAll();this.harmony?.dispose();this.click?.dispose();this.bass=undefined;this.harmony=undefined;this.click=undefined;}
}
