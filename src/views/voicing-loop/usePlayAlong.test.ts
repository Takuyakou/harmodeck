import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { expect, it } from "vitest";
import { usePlayAlong } from "./usePlayAlong";

it("counts the selected chords after leading and internal rests", () => {
  const spans = [-1, 0, -1, 1, 2].map((eventIndex, startBeat) => ({
    kind: eventIndex < 0 ? "rest" : "chord", startBeat, durationBeats: 1, eventIndex,
  }));
  function Count() {
    const {count} = usePlayAlong({
      active: true, mode: "exact", status: "ready", bpm: 90, position: () => undefined,
      snapshot: {spans, events: [{},{},{}]} as unknown as NonNullable<Parameters<typeof usePlayAlong>[0]["snapshot"]>,
      plan: {events: [0,1,2].map(() => ({status:"SUPPORTED",voicing:{midiNotes:[60]}}))} as unknown as NonNullable<Parameters<typeof usePlayAlong>[0]["plan"]>,
      range: {first: 1, last: 2},
    });
    return String(count.total);
  }
  expect(renderToStaticMarkup(createElement(Count))).toBe("2");
});
