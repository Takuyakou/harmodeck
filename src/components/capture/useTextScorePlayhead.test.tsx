// @vitest-environment jsdom

import { act, useRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * review #20: the text intake's line against a fake output clock with a device delay of 0, 20 and 150 ms.
 * The transport counts from the press; the first note is booked 0.1 s later and leaves the speakers one
 * device delay after that.
 */
const fake = vi.hoisted(() => ({ raw: undefined as unknown, startInfo: undefined as unknown, controllerStatus: "playing" }));

vi.mock("tone", () => ({
  getContext: () => ({ rawContext: fake.raw }),
  now: () => 0,
  immediate: () => 0,
}));
vi.mock("../../audio/chordPreview", () => ({ getLastPreviewStartInfo: () => fake.startInfo }));
vi.mock("../../audio/playbackController", () => ({ playbackController: { getState: () => ({ status: fake.controllerStatus }) } }));

import { audibleDelaySecondsFor } from "../../audio/audibleClock";
import type { TextTransport, TextTransportState } from "../../audio/textTransport";
import { useTextScorePlayhead } from "./useTextScorePlayhead";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(async () => {
  fake.controllerStatus = "playing";
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
});

const BPM = 60;
const BEATS_PER_BAR = 4;

function Harness({ positionBeats }: { positionBeats: number }): ReactNode {
  const previewRef = useRef<HTMLDivElement>(null);
  const transport = { position: () => positionBeats } as unknown as TextTransport;
  const state: TextTransportState = { status: "playing", positionBeats: 0, playAnchor: 0, bpm: BPM, loop: false };
  useTextScorePlayhead(previewRef, transport, state, BEATS_PER_BAR, 2, true);
  return (
    <div ref={previewRef}>
      <div data-testid="extended-text-bar" data-bar="1"><div data-testid="text-smooth-playhead" /></div>
      <div data-testid="extended-text-bar" data-bar="2"><div data-testid="text-smooth-playhead" /></div>
    </div>
  );
}

describe("review #20: the text intake's line moves with the sound", () => {
  for (const latencyMs of [0, 20, 150]) {
    it(`a ${latencyMs} ms device delay`, async () => {
      const latency = latencyMs / 1000;
      const start = 10;
      fake.raw = {
        currentTime: start,
        outputLatency: latency,
        baseLatency: 0,
        createAnalyser: () => undefined,
        getOutputTimestamp: () => ({ contextTime: start - latency, performanceTime: performance.now() }),
      };
      const booked = start + 0.1;
      fake.startInfo = { audioStartTime: booked, audibleDelaySeconds: audibleDelaySecondsFor(booked) };
      const heardAfter = booked - (start - latency);
      // One second after the first note is heard, the transport (counting from the press) is this far in.
      const pressElapsed = heardAfter + 1;
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      roots.push(root);
      await act(async () => { root.render(<Harness positionBeats={pressElapsed * BPM / 60} />); });
      const line = container.querySelector<HTMLElement>("[data-bar='1'] [data-testid='text-smooth-playhead']")!;
      const lineSeconds = (Number.parseFloat(line.style.left) / 100) * BEATS_PER_BAR * 60 / BPM;
      expect(Math.abs(lineSeconds - 1)).toBeLessThanOrEqual(0.02);
    });
  }
});

describe("V433 B3: the first play waits for the instrument", () => {
  it("holds the line at the start until the first note is booked, then moves with the sound", async () => {
    fake.raw = undefined;
    // The previous play's start is still the last one announced; the new one has not been booked yet.
    fake.startInfo = { audioStartTime: 1, audibleDelaySeconds: 0.02 };
    fake.controllerStatus = "starting";
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    roots.push(root);
    // The transport has counted 1.4 s from the press while the samples load.
    await act(async () => { root.render(<Harness positionBeats={1.4 * BPM / 60} />); });
    const line = container.querySelector<HTMLElement>("[data-bar='1'] [data-testid='text-smooth-playhead']")!;
    expect(line.style.left).toBe("0%");
    fake.controllerStatus = "playing";
    await act(async () => { root.render(<Harness positionBeats={0.52 * BPM / 60} />); });
    const lineSeconds = (Number.parseFloat(line.style.left) / 100) * BEATS_PER_BAR * 60 / BPM;
    expect(Math.abs(lineSeconds - 0.5)).toBeLessThanOrEqual(0.001);
  });
});
