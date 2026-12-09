/* global AudioWorkletProcessor, registerProcessor, currentFrame, sampleRate */

/**
 * V431t §2: the raw PCM tap, inside the audio render thread.
 *
 * V431q recorded the destination with MediaRecorder's lossless PCM WebM and decoded it back. A click is one or two
 * samples, so an encoder/decoder boundary is exactly where a measurement must not have a room of its own. This
 * processor reads the destination's input as it is rendered: every render quantum is copied, left and right kept
 * apart, and posted to the main thread with the buffers transferred. The main thread only concatenates the quanta.
 *
 * Each message carries the processor's own render-quantum count (`call`), so the main thread can tell a quantum that
 * was never rendered from one whose message went missing. The fixture build loads this file (and only the fixture
 * build); it is never part of the product.
 */

const DEFAULT_QUANTUM_FRAMES = 128;

class PcmTapProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    // Counts every render quantum this processor has seen, recording or not.
    this.calls = 0;
    this.port.onmessage = (event) => {
      const message = event.data || {};
      if (message.type === "start") {
        this.recording = true;
        this.port.postMessage({ type: "started", call: this.calls, sampleRate, frame: currentFrame });
      } else if (message.type === "stop") {
        this.recording = false;
        this.port.postMessage({ type: "stopped", call: this.calls, frame: currentFrame });
      }
    };
  }

  process(inputs) {
    this.calls += 1;
    if (!this.recording) return true;
    const input = inputs[0];
    const connected = input !== undefined && input.length > 0;
    const frames = connected ? input[0].length : DEFAULT_QUANTUM_FRAMES;
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    if (connected) {
      left.set(input[0]);
      // A mono source arrives as one channel; the tap always reports two so the analysis can compare them.
      right.set(input[1] !== undefined ? input[1] : input[0]);
    }
    // V431y §2: the quantum carries the frame of its own first sample, so the main thread can say exactly which
    // audio-clock time the first recorded sample is, and a `__lvAuditionTrace` time can be turned into a sample.
    // A silent quantum is still a quantum: it is posted so that a gap in the count means a lost render, not silence.
    this.port.postMessage({ type: "quantum", call: this.calls, frame: currentFrame, left, right }, [left.buffer, right.buffer]);
    return true;
  }
}

registerProcessor("lv-pcm-tap", PcmTapProcessor);
