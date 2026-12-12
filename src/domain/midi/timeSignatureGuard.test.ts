import { describe, expect, it } from "vitest";
import { beatsPerBar } from "./timing";
import { parseRawSmf } from "./rawSmf";

/**
 * V434-R1 C-01 (deny patch): the SMF time signature is `nn dd`; dd is a byte exponent, so an unchecked value
 * makes the bar length tiny and totalBars explode. Only numerator 1–32 and denominator 1…64 are accepted; an
 * out-of-range event is ignored and the previous meter (or 4/4) stays.
 */
function smfWithMeter(numerator: number, dd: number): Uint8Array {
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  push(0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0); // MThd, format 0, 1 track, 480 ppq
  push(0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 21); // MTrk, length 21
  push(0x00, 0xff, 0x58, 0x04, numerator, dd, 24, 8); // time signature
  push(0x00, 0x90, 60, 100); // note on
  push(0x83, 0x60, 0x80, 60, 0); // note off after 480 ticks
  push(0x00, 0xff, 0x2f, 0x00); // end of track
  return Uint8Array.from(bytes);
}

describe("V434-R1 C-01 the SMF meter guard", () => {
  it("ignores an exponent denominator instead of making a tiny bar", () => {
    const raw = parseRawSmf(smfWithMeter(4, 255));
    expect(raw.timeSignature).toEqual([4, 4]);
  });

  it("accepts the writeable meters", () => {
    expect(parseRawSmf(smfWithMeter(3, 3)).timeSignature).toEqual([3, 8]);
    expect(parseRawSmf(smfWithMeter(7, 2)).timeSignature).toEqual([7, 4]);
  });

  it("refuses an out-of-range numerator and denominator in the bar length", () => {
    expect(beatsPerBar([4, 2 ** 200])).toBe(4);
    expect(beatsPerBar([300, 4])).toBe(4);
    expect(beatsPerBar([4, 4])).toBe(4);
    expect(beatsPerBar([3, 8])).toBe(1.5);
  });
});
