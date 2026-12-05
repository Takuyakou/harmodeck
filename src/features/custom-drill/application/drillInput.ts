import { noteEpochMs } from "../../../domain/customDrill/clock";
import { liveMidiService } from "../../../liveMidi/liveMidiService";
import type { RawLiveMidiEventBatch } from "../../../liveMidi/types";

export interface DrillInputNote { readonly epochMs: number; readonly pitch: number; readonly velocity: number }

export type DrillInputSource = (listener: (batch: RawLiveMidiEventBatch) => void) => () => void;

const epochNow = () => performance.timeOrigin + performance.now();

/** Note-ons only (status 0x90 with velocity > 0), each at Rust's arrival time (epoch ms). */
export function subscribeDrillNotes(
  onNote: (note: DrillInputNote) => void,
  source: DrillInputSource = liveMidiService.subscribeBatches,
  now: () => number = epochNow,
): () => void {
  return source((batch) => {
    for (const event of batch.events) {
      if ((event.status & 0xf0) !== 0x90 || event.data2 <= 0) continue;
      onNote({ epochMs: noteEpochMs(event, batch, now), pitch: event.data1, velocity: event.data2 });
    }
  });
}
