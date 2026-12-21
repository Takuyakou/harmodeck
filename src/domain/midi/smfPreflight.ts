import { IntakeBudgetError, MIDI_INTAKE_LIMITS } from "../../security/intakeBudgets";
import type { RawSmfStructureLimits } from "./rawSmf";

/** Walk chunk and event boundaries before midi-file allocates events or decodes text. */
export function preflightSmf(bytes: Uint8Array, limits: RawSmfStructureLimits = MIDI_INTAKE_LIMITS) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const invalid = (): never => { throw new Error("Invalid or incomplete MIDI data"); };
  if (bytes.length < 14 || view.getUint32(0) !== 0x4d546864 || view.getUint32(4) < 6) invalid();
  const tracks = view.getUint16(10);
  if (tracks > limits.maxTracks) throw new IntakeBudgetError("midi-track-count");
  if (!tracks) invalid();
  if (view.getUint16(8) === 2) throw new Error("MIDI format 2 is unsupported because it contains independent timelines");
  const division = view.getUint16(12);
  if (!division || division >= 0x8000) throw new Error("SMPTE time division is unsupported; PPQ ticks are required");
  let pos = 8 + view.getUint32(4);
  let end = 0, events = 0, notes = 0, text = 0;
  function variableLength(): number {
    let value = 0;
    for (let i = 0; i < 4 && pos < end; i++) {
      const byte = bytes[pos++];
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    return invalid();
  }
  for (let i = 0; i < tracks; i++) {
    if (pos + 8 > bytes.length || view.getUint32(pos) !== 0x4d54726b) invalid();
    end = pos + 8 + view.getUint32(pos + 4);
    if (end > bytes.length) invalid();
    pos += 8;
    let running = 0, tick = 0;
    while (pos < end) {
      if (++events > limits.maxEvents) throw new IntakeBudgetError("midi-event-count");
      tick += variableLength();
      if (tick > division * limits.maxDurationBeats) throw new IntakeBudgetError("midi-duration");
      if (pos >= end) invalid();
      const status = bytes[pos] < 128 ? running : bytes[pos++];
      if (!status) invalid();
      if (status >= 0xf0) {
        if (status !== 0xff && status !== 0xf0 && status !== 0xf7) invalid();
        const kind = status === 0xff ? bytes[pos++] : -1;
        const size = variableLength();
        if (kind >= 1 && kind <= 7) {
          if (size > limits.maxMetadataCodeUnitsPerEvent) throw new IntakeBudgetError("midi-metadata-event");
          text += size;
          if (text > limits.maxMetadataCodeUnitsTotal) throw new IntakeBudgetError("midi-metadata-total");
        }
        pos += size;
      } else {
        running = status;
        const type = status >> 4;
        pos += type === 12 || type === 13 ? 1 : 2;
        if (type === 9 && bytes[pos - 1] > 0 && ++notes > limits.maxNotes)
          throw new IntakeBudgetError("midi-note-count");
      }
      if (pos > end) invalid();
    }
  }
}
