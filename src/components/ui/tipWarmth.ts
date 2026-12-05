import { liveMidiService } from "../../liveMidi/liveMidiService";

/**
 * V420-UI-3: the shared timing of the hover chips (`.lv-tip`). `data-tip-warm` on <html> while a chip has shown in the
 * last second; `data-tip-pressed` while a pointer button is down; `data-tip-quiet` for 2 s after a MIDI note-on.
 */
const FIRST_MS = 500;
const WARM_MS = 1000;
const QUIET_MS = 2000;

export function installTipWarmth(root: HTMLElement = document.documentElement, subscribe = liveMidiService.subscribeBatches): () => void {
  let shown: ReturnType<typeof setTimeout> | undefined;
  let cool: ReturnType<typeof setTimeout> | undefined;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const hostOf = (target: EventTarget | null) => (target instanceof Element ? target.closest(".lv-tip-host") : null);
  const hasChip = (host: Element) => Array.from(host.children).some((child) => child.classList.contains("lv-tip"));
  const onOver = (event: PointerEvent) => {
    const host = hostOf(event.target);
    if (!host || !hasChip(host)) return;
    clearTimeout(cool);
    clearTimeout(shown);
    shown = setTimeout(() => root.setAttribute("data-tip-warm", ""), root.hasAttribute("data-tip-warm") ? 0 : FIRST_MS);
  };
  const onOut = (event: PointerEvent) => {
    const host = hostOf(event.target);
    if (!host || (event.relatedTarget instanceof Node && host.contains(event.relatedTarget))) return;
    clearTimeout(shown);
    clearTimeout(cool);
    cool = setTimeout(() => root.removeAttribute("data-tip-warm"), WARM_MS);
  };
  const onDown = () => root.setAttribute("data-tip-pressed", "");
  const onUp = () => root.removeAttribute("data-tip-pressed");
  document.addEventListener("pointerover", onOver);
  document.addEventListener("pointerout", onOut);
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", onUp, true);
  const unsubscribe = subscribe((batch: { events: readonly { status: number; data2: number }[] }) => {
    if (!batch.events.some((event) => (event.status & 0xf0) === 0x90 && event.data2 > 0)) return;
    root.setAttribute("data-tip-quiet", "");
    clearTimeout(quiet);
    quiet = setTimeout(() => root.removeAttribute("data-tip-quiet"), QUIET_MS);
  });
  return () => {
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("pointerup", onUp, true);
    document.removeEventListener("pointercancel", onUp, true);
    unsubscribe();
    clearTimeout(shown); clearTimeout(cool); clearTimeout(quiet);
    for (const name of ["data-tip-warm", "data-tip-pressed", "data-tip-quiet"]) root.removeAttribute(name);
  };
}
