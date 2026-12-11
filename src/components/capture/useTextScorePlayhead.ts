import { useEffect, type RefObject } from "react";
import { getLastPreviewStartInfo } from "../../audio/chordPreview";
import { playbackController } from "../../audio/playbackController";
import type { TextTransport, TextTransportState } from "../../audio/textTransport";

/** P24-05: the card's place in the bar; the new preview writes it as data, the old one as inline style. */
function numeric(element: HTMLElement, name: "left" | "width"): number {
  const raw = element.dataset[name] ?? element.style[name];
  const value = Number.parseFloat(raw ?? "");
  return Number.isFinite(value) ? value : 0;
}

/** Paint only the active score bar and its line; React never renders per frame. */
export function useTextScorePlayhead(
  previewRef: RefObject<HTMLElement | null>, transport: TextTransport,
  state: TextTransportState, beatsPerBar: number, bars: number, sourceMatches: boolean,
) {
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview || !bars || !Number.isFinite(beatsPerBar) || beatsPerBar <= 0) return;
    let frame = 0;
    let activeBar: HTMLElement | null = null;
    let activeBand: HTMLElement | null = null;
    let line: HTMLElement | null = null;
    const clear = () => {
      if (activeBar) { activeBar.dataset.playbackActive = "false"; activeBar.dataset.playheadVisible = "false"; }
      if (activeBand) activeBand.dataset.playbackActive = "false";
      activeBar = null; activeBand = null; line = null;
    };
    const cardsIn = (bar: HTMLElement) => [...bar.querySelectorAll<HTMLElement>("[data-testid='text-preview-band'],[data-testid='text-preview-rest']")]
      .filter(card => card.hasAttribute("data-left") && card.closest("[data-testid='extended-text-bar']") === bar)
      .sort((left, right) => numeric(left, "left") - numeric(right, "left"));
    // V431i: `textTransport` counts from the press; the first note is booked one booking time later. The
    // transport is not changed: the screen holds the line back by the delay the preview announced.
    let seenStart = getLastPreviewStartInfo();
    let leadBeats = Math.max(0, seenStart?.audibleDelaySeconds ?? 0) * state.bpm / 60;
    const paint = () => {
      const startInfo = getLastPreviewStartInfo();
      if (startInfo !== seenStart) {
        seenStart = startInfo;
        leadBeats = Math.max(0, startInfo?.audibleDelaySeconds ?? 0) * state.bpm / 60;
      }
      // V431i: only a running transport is held back by the preview's booking delay. A stopped or paused score
      // shows the seek position as it is (clicking bar 2 must light bar 2, not the bar a lead-time earlier).
      // V433 B3: until the first note is booked (the first play waits for the instrument), the transport already
      // counts from the press; the line holds where the play starts instead of running ahead and jumping back.
      const position = state.status !== "playing"
        ? transport.position()
        : playbackController.getState().status === "starting"
          ? state.positionBeats
          : Math.max(0, transport.position() - leadBeats);
      const barNumber = Math.min(bars, Math.max(1, Math.floor(position / beatsPerBar) + 1));
      const progress = Math.max(0, Math.min(1, (position - (barNumber - 1) * beatsPerBar) / beatsPerBar));
      if (!sourceMatches) { clear(); return; }
      if (!activeBar || Number(activeBar.dataset.bar) !== barNumber) {
        clear();
        activeBar = preview.querySelector<HTMLElement>(`[data-testid='extended-text-bar'][data-bar='${barNumber}']`);
        line = activeBar?.querySelector<HTMLElement>("[data-testid='text-smooth-playhead']") ?? null;
        if (activeBar && state.status !== "stopped") activeBar.scrollIntoView?.({ block: "nearest" });
      }
      if (!activeBar) return;
      activeBar.dataset.playheadVisible = "true";
      activeBar.dataset.playbackActive = state.status === "playing" ? "true" : "false";
      const percent = progress * 100;
      if (line) line.style.left = `${percent}%`;
      const cards = cardsIn(activeBar);
      let nextBand: HTMLElement | null = null;
      // V420-FIX1: the cards are equal-width faces but their sounding ranges are not; the line goes inside the
      // sounding card at the time's share of that range, so the line and the lit card never disagree.
      if (cards.length) {
        const index = cards.findIndex((card, cardIndex) => {
          const left = numeric(card, "left");
          const right = cardIndex + 1 < cards.length ? numeric(cards[cardIndex + 1]!, "left") : 100;
          return percent >= left && percent < right;
        });
        if (index >= 0) {
          const card = cards[index]!;
          const left = numeric(card, "left");
          const right = index + 1 < cards.length ? numeric(cards[index + 1]!, "left") : 100;
          const ratio = right > left ? Math.max(0, Math.min(1, (percent - left) / (right - left))) : 0;
          nextBand = card;
          const parent = line?.offsetParent as HTMLElement | null;
          if (line && parent) {
            const cardRect = card.getBoundingClientRect();
            const parentRect = parent.getBoundingClientRect();
            line.style.left = `${cardRect.left - (parentRect.left + parent.clientLeft) + ratio * cardRect.width}px`;
          }
        }
      }
      // The older bar draws its own time-proportional bands; its percent line and highlight stay as they were.
      nextBand ??= [...activeBar.querySelectorAll<HTMLElement>("[data-testid='text-preview-band']")]
        .find(band => percent >= numeric(band, "left") && percent < numeric(band, "left") + numeric(band, "width")) ?? null;
      if (nextBand !== activeBand) {
        if (activeBand) activeBand.dataset.playbackActive = "false";
        activeBand = nextBand;
      }
      if (activeBand) activeBand.dataset.playbackActive = state.status === "playing" ? "true" : "false";
    };
    const tick = () => { paint(); frame = requestAnimationFrame(tick); };
    paint();
    if (state.status === "playing") frame = requestAnimationFrame(tick);
    return () => { if (frame) cancelAnimationFrame(frame); clear(); };
  }, [previewRef, transport, state.status, state.positionBeats, state.bpm,
    state.snapshot, beatsPerBar, bars, sourceMatches]);
}
