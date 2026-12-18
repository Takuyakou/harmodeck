import { useLayoutEffect, useRef } from "react";

// Only animate a newly selected panel. Never duplicate a mounted player,
// move focus, or restart the animation for a beat/score update.
export function usePanelChange<T extends HTMLElement>(selection: string) {
  const element = useRef<T>(null);
  const previous = useRef(selection);
  useLayoutEffect(() => {
    if (selection === previous.current) return;
    previous.current = selection;
    if (!element.current?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && new URLSearchParams(location.search).get("motion") !== "1") return;
    const animation = element.current.animate(
      // From above, not below: a panel that fills its scroller exactly would stick out at the bottom for a moment,
      // show a scrollbar and jump sideways when it went again.
      [{ opacity: .42, translate: "0 -5px" }, { opacity: 1, translate: "0 0" }],
      { duration: 205, easing: "cubic-bezier(.22,.75,.24,1)" }
    );
    return () => animation.cancel();
  }, [selection]);
  return element;
}
