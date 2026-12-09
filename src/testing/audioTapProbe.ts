import * as Tone from "tone";
import { audibleAudioTime } from "../audio/audibleClock";

/**
 * V430-FIX2 §1: an e2e-only tap on the app's own Tone destination. The keyboard monitor is a real instrument, so a
 * test must measure the sound it really makes rather than a fake one. `window.__lvAudioTap` samples a native
 * AnalyserNode connected after `Tone.getDestination()` and reports the loudest frame's RMS over a window.
 *
 * Loaded only when the fixture build asks for it (`VITE_P527_E2E_FIXTURE=1`); never part of a production build.
 */
export interface AudioTap {
  /** Connects the analyser now (the first key press also does it). A shorter `fftSize` narrows the RMS window. */
  start(fftSize?: number): boolean;
  /** The loudest frame's RMS over `ms` milliseconds. */
  rms(ms: number): Promise<number>;
  /** The analyser's RMS right now, for a frame that must time the picture and the sound together. */
  sample(): number;
  /** The device's own clocks, for a measurement that has to say which clock it trusted. */
  info(): {
    currentTime: number;
    baseLatency: number;
    outputLatency: number;
    stampContextTime: number;
    stampPerformanceTime: number;
    performanceNow: number;
    audibleTime: number;
    nativeContext: boolean;
  };
}

export function installAudioTapProbe(): void {
  const scope = window as typeof window & { __lvAudioTap?: AudioTap };
  let analyser: AnalyserNode | undefined;
  let windowSize = 2048;

  const ensure = (fftSize = windowSize): AnalyserNode => {
    windowSize = fftSize;
    if (analyser && analyser.context.state !== "closed") {
      if (analyser.fftSize !== fftSize) analyser.fftSize = fftSize;
      return analyser;
    }
    const context = Tone.getContext();
    analyser = context.rawContext.createAnalyser();
    analyser.fftSize = fftSize;
    // The bench listens to the instruments themselves: the app's master volume must not hide them.
    Tone.getDestination().mute = false;
    Tone.connect(Tone.getDestination(), analyser);
    return analyser;
  };

  const frame = (node: AnalyserNode): number => {
    const data = new Float32Array(node.fftSize);
    node.getFloatTimeDomainData(data);
    let sum = 0;
    for (const value of data) sum += value * value;
    return Math.sqrt(sum / data.length);
  };

  const loudest = (ms: number): Promise<number> => {
    const node = ensure();
    return new Promise<number>((resolve) => {
      const end = performance.now() + Math.max(1, ms);
      let peak = 0;
      const tick = () => {
        peak = Math.max(peak, frame(node));
        if (performance.now() < end) requestAnimationFrame(tick);
        else resolve(peak);
      };
      requestAnimationFrame(tick);
    });
  };

  scope.__lvAudioTap = {
    start(fftSize) { ensure(fftSize); return true; },
    rms: (ms) => loudest(ms),
    sample: () => frame(ensure()),
    info() {
      const node = ensure();
      const context = node.context as AudioContext;
      const stamp = context.getOutputTimestamp?.();
      return {
        currentTime: context.currentTime,
        baseLatency: context.baseLatency ?? 0,
        outputLatency: context.outputLatency ?? 0,
        stampContextTime: stamp?.contextTime ?? 0,
        stampPerformanceTime: stamp?.performanceTime ?? 0,
        performanceNow: performance.now(),
        audibleTime: audibleAudioTime(),
        nativeContext: context instanceof AudioContext,
      };
    },
  };
}

declare global {
  interface Window {
    __lvAudioTap?: AudioTap;
  }
}
