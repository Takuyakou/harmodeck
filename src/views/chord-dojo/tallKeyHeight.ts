import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * UI-01: in a window taller than 760px the keyboard of 2-5-1 Master grows with the window (128px at 760 and below, up
 * to 200px), so a tall window is not left a third empty under it. The Harmony Lab keeps its 150px keyboard.
 */
export function tallKeyHeight(windowHeight: number): number {
  if (!(windowHeight > 760)) return 128;
  return Math.round(Math.min(200, 128 + (windowHeight - 760) * 0.55));
}

/** The marks on the keys grow with the keys (1 at 128px, at most 1.4). */
export function tallMarkScale(keyHeight: number): number {
  return Math.round(Math.min(1.4, Math.max(1, keyHeight / 128)) * 100) / 100;
}

export function useTallKeyHeight(): number {
  const read = () => (typeof window === "undefined" ? 128 : tallKeyHeight(window.innerHeight));
  const [height, setHeight] = useState(read);
  useEffect(() => {
    const update = () => setHeight(read());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return height;
}

/**
 * UI-01: the Harmony Lab stage uses its larger type only when it still fits. A window 821px or taller tries it; when
 * the page (`#main-content`) would then scroll, the stage goes back to its compact sizes before anything is painted.
 * The trial starts again whenever `fitKey` changes (another drill, mode, key or staff setting) or the window resizes.
 */
export function useRoomyStage(fitKey: string): boolean {
  const [windowSize, setWindowSize] = useState(() => (typeof window === "undefined" ? { w: 0, h: 0 } : { w: window.innerWidth, h: window.innerHeight }));
  const [fits, setFits] = useState(true);
  const tall = windowSize.h >= 821;
  useEffect(() => {
    const update = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useLayoutEffect(() => { setFits(true); }, [fitKey, windowSize.w, windowSize.h]);
  useLayoutEffect(() => {
    if (!tall || !fits) return;
    const main = document.getElementById("main-content");
    if (main && main.scrollHeight > main.clientHeight) setFits(false);
  });
  return tall && fits;
}

/**
 * FLOW-01: `useRoomyStage` plus the room that is left over. While the roomy stage fits, the free height between the
 * element marked `data-stage-fit-end` and the bottom of the page is handed back as `extra` (at most `maxExtra`), so
 * the keyboard can take it. When something later grows (a second row of cards, a banner) `extra` gives the room back
 * first; only when it is used up does the stage return to its compact sizes.
 */
export function useStageFit(fitKey: string, maxExtra: number, watchLateLayout = false): { readonly roomy: boolean; readonly extra: number } {
  const [windowSize, setWindowSize] = useState(() => (typeof window === "undefined" ? { w: 0, h: 0 } : { w: window.innerWidth, h: window.innerHeight }));
  const [fits, setFits] = useState(true);
  const [extra, setExtra] = useState(0);
  /** Once the room was given back, it is not taken again until the stage changes (no growing and shrinking in turn). */
  const locked = useRef(false);
  const tall = windowSize.h >= 821;
  useEffect(() => {
    const update = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useLayoutEffect(() => { locked.current = false; setFits(true); setExtra(0); }, [fitKey, windowSize.w, windowSize.h]);
  useLayoutEffect(() => {
    if (!tall || !fits) return;
    const main = document.getElementById("main-content");
    if (!main) return;
    const over = main.scrollHeight - main.clientHeight;
    if (over > 0) {
      locked.current = true;
      if (extra > 0) setExtra(Math.max(0, extra - over));
      else setFits(false);
      return;
    }
    if (locked.current || extra >= maxExtra) return;
    const end = main.querySelector("[data-stage-fit-end]");
    if (!end) return;
    const padding = Number.parseFloat(getComputedStyle(main).paddingBottom) || 0;
    const spare = Math.floor(main.getBoundingClientRect().bottom - padding - end.getBoundingClientRect().bottom) - 6;
    if (spare >= 8) setExtra(Math.min(maxExtra, extra + spare));
  });
  // On the wide Master score desk, a changed range can resize the SVG after this layout effect.
  // Observe only that opt-in layout and give excess space back using the same shrink/fallback
  // rules; never expand in the observer, so toggling the score does not create a size loop.
  useLayoutEffect(() => {
    if (!watchLateLayout || !tall || !fits || typeof ResizeObserver === "undefined") return;
    const main = document.getElementById("main-content");
    const end = main?.querySelector("[data-stage-fit-end]");
    if (!main || !end) return;
    const observer = new ResizeObserver(() => {
      const over = main.scrollHeight - main.clientHeight;
      if (over <= 1) return;
      locked.current = true;
      if (extra > 0) setExtra(Math.max(0, extra - over));
      else setFits(false);
    });
    observer.observe(main);
    observer.observe(end);
    if (end.parentElement) observer.observe(end.parentElement);
    return () => observer.disconnect();
  }, [watchLateLayout, tall, fits, extra, fitKey, windowSize.w, windowSize.h]);
  return { roomy: tall && fits, extra: tall && fits ? extra : 0 };
}
