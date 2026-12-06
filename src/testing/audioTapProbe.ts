import * as Tone from "tone";

/**
 * V430-FIX2 §1: an e2e-only tap on the app's own Tone destination. The keyboard monitor is a real instrument, so a
 * test must measure the sound it really makes rather than a fake one. `window.__lvAudioTap` samples a native
 * AnalyserNode connected after `Tone.getDestination()` and reports the loudest frame's RMS over a window.
 *
 * Loaded only when the fixture build asks for it (`VITE_P527_E2E_FIXTURE=1`); never part of a production build.
 */
export interface AudioTap {
  /** Connects the analyser now (the first key press also does it). */
  start(): boolean;
  /** The loudest frame's RMS over `ms` milliseconds. */
  rms(ms: number): Promise<number>;
}

export function installAudioTapProbe(): void {
  const scope = window as typeof window & { __lvAudioTap?: AudioTap };
  let analyser: AnalyserNode | undefined;

  const ensure = (): AnalyserNode => {
    if (analyser && analyser.context.state !== "closed") return analyser;
    const context = Tone.getContext();
    analyser = context.rawContext.createAnalyser();
    analyser.fftSize = 2048;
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
    start() { ensure(); return true; },
    rms: (ms) => loudest(ms),
  };
}

declare global {
  interface Window {
    __lvAudioTap?: AudioTap;
  }
}
