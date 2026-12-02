import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { displayDegreeLabel } from "../../../ui/chordText";
import { easeOutCubic } from "../../../voicingPractice/timelineFollow";

/**
 * CARD-01: the Harmony Lab's chords are one row of cards that slides sideways, as in Voicing Loop.
 * - Every card is at least wide enough for its degree, the T / SD / D mark and, on each side, the speaker or the ✓.
 * - When the row fits, the cards share the width and nothing moves.
 * - When it does not, each passed chord turns the row so the chord before the one to play sits at the left edge
 *   (its motion badge reads from that chord), in the same 0.25 s ease as Voicing Loop's page turn.
 * - The mouse wheel turns it too; the next chord brings it back.
 */
export const STRIP_TURN_MS = 250;
/** Room for the speaker (right: 8px inset + 12px icon + 4px air) and the ✓ (left) beside the degree row. */
export const STRIP_SIDE_PX = 24;
/** What the text measure can miss against the page (spaces, font fallback): a little more room. */
const MEASURE_SLACK_PX = 4;
export const STRIP_CARD_MIN_PX = 112;
/** The chip's padding, border and gap to the degree (`.dojo-card-fn`). */
const CHIP_EXTRA_PX = 3 * 2 + 1 * 2 + 5;

/** Where the row scrolls to: the card before `focus` at the left edge, never past either end. */
export function stripScrollTarget(cardLefts: readonly number[], focus: number, viewportWidth: number, contentWidth: number): number {
  const max = Math.max(0, contentWidth - viewportWidth);
  const origin = cardLefts[0] ?? 0;
  const anchor = cardLefts[Math.min(cardLefts.length - 1, Math.max(0, focus - 1))] ?? origin;
  return Math.max(0, Math.min(max, anchor - origin));
}

/** The narrowest a card may be: its widest degree row with the speaker's and the ✓'s room on both sides. */
export function stripCardMin(widestRow: number, floorPx: number = STRIP_CARD_MIN_PX, sidePx: number = STRIP_SIDE_PX): number {
  return Math.max(floorPx, Math.ceil(widestRow) + 2 * sidePx);
}

/** WARM-01: a row of short cards (the warm-up's eight scale notes) may set a lower floor and less side room. */
export interface StripOptions { readonly floorPx?: number; readonly sidePx?: number }

export interface StripLabel { readonly degree: string; readonly fn?: string }

let canvas: HTMLCanvasElement | undefined;
function textWidth(text: string, font: string): number {
  canvas ??= document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return text.length * 8;
  context.font = font;
  return context.measureText(text).width;
}

/**
 * `focus` is the card to keep in view; `layoutKey` changes when the drill, key, mode or the stage's type size changes
 * (the row is measured again and put in place without the slide).
 */
export function useCardStrip(labels: readonly StripLabel[], focus: number, layoutKey: string, options: StripOptions = {}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const animation = useRef<number | undefined>(undefined);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const edges = useCallback(() => {
    const viewport = viewportRef.current;
    const frame = frameRef.current;
    if (!viewport || !frame) return;
    const max = viewport.scrollWidth - viewport.clientWidth;
    frame.toggleAttribute("data-scrolls", max > 1);
    frame.toggleAttribute("data-more-left", viewport.scrollLeft > 1);
    frame.toggleAttribute("data-more-right", max - viewport.scrollLeft > 1);
  }, []);

  /** The card's least width from the labels themselves, so a hidden (記憶) card is as wide as when it turns over. */
  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const frame = frameRef.current;
    const degree = viewport?.querySelector<HTMLElement>(".dojo-endless-degree");
    if (!viewport || !frame || !degree) return;
    const style = getComputedStyle(degree);
    const degreeFont = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const chipFont = `700 9px ${style.fontFamily}`;
    let widest = 0;
    for (const label of labelsRef.current) {
      const width = textWidth(displayDegreeLabel(label.degree), degreeFont) + (label.fn ? textWidth(label.fn, chipFont) + CHIP_EXTRA_PX : 0);
      widest = Math.max(widest, width + MEASURE_SLACK_PX);
    }
    // The rows on the page, where they show (a hidden 記憶 card's row is blank and counts by its label above).
    for (const row of viewport.querySelectorAll<HTMLElement>(".hl-card:not([data-hidden]) .dojo-card-degree-row")) {
      widest = Math.max(widest, row.getBoundingClientRect().width);
    }
    frame.style.setProperty("--hl-card-min", `${stripCardMin(widest, optionsRef.current.floorPx, optionsRef.current.sidePx)}px`);
  }, []);

  const turnTo = useCallback((index: number, slide: boolean) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const cards = [...viewport.querySelectorAll<HTMLElement>(".hl-cards > .hl-card")];
    const target = stripScrollTarget(cards.map((card) => card.offsetLeft), index, viewport.clientWidth, viewport.scrollWidth);
    if (animation.current !== undefined) cancelAnimationFrame(animation.current);
    animation.current = undefined;
    if (Math.abs(viewport.scrollLeft - target) <= 1) { edges(); return; }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!slide || reduced || typeof requestAnimationFrame !== "function") {
      viewport.scrollLeft = target;
      edges();
      return;
    }
    const start = viewport.scrollLeft;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / STRIP_TURN_MS);
      viewport.scrollLeft = start + (target - start) * easeOutCubic(progress);
      edges();
      animation.current = progress < 1 ? requestAnimationFrame(tick) : undefined;
    };
    animation.current = requestAnimationFrame(tick);
  }, [edges]);

  // A new drill, key, mode or type size: measure, then put the row in place at once.
  useLayoutEffect(() => {
    measure();
    turnTo(focusRef.current, false);
  }, [layoutKey, measure, turnTo]);

  // The next chord: slide to it.
  useLayoutEffect(() => { turnTo(focus, true); }, [focus, turnTo]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (viewport.scrollWidth - viewport.clientWidth <= 1 || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      if (animation.current !== undefined) cancelAnimationFrame(animation.current);
      animation.current = undefined;
      viewport.scrollLeft += event.deltaY;
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("scroll", edges, { passive: true });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => { turnTo(focusRef.current, false); }) : undefined;
    observer?.observe(viewport);
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) { measure(); turnTo(focusRef.current, false); } });
    return () => {
      alive = false;
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("scroll", edges);
      observer?.disconnect();
      if (animation.current !== undefined) cancelAnimationFrame(animation.current);
    };
  }, [edges, measure, turnTo]);

  return { frameRef, viewportRef };
}
