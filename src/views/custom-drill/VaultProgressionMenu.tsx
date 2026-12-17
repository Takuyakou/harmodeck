/** V420-CD-3: the Deck's progressions for Create and Stage replacement. */
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import { parseDrillKey } from "../../domain/customDrill/notes";

export interface VaultProgressionMenuProps {
  readonly open: boolean;
  readonly items: readonly DrillVaultProgression[];
  readonly menuId: string;
  readonly originRef: RefObject<HTMLButtonElement>;
  /** Shown instead of the rows when there is nothing to pick (the screen knows why). */
  readonly emptyText: string;
  readonly onPick: (progression: DrillVaultProgression) => void;
  readonly onClose: () => void;
}

type Bounds = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
type Placement = { left: number; top: number; width: number; maxHeight: number; side: "below" | "above" };

/** Prefer below/left. If the whole menu does not fit, align its other edge or use the larger vertical space. */
export function placeVaultProgressionMenu(origin: Bounds, preferredHeight: number, view: Bounds): Placement {
  const inset = 8;
  const gap = 6;
  const leftLimit = view.left + inset;
  const rightLimit = view.right - inset;
  const topLimit = view.top + inset;
  const bottomLimit = view.bottom - inset;
  const width = Math.max(1, Math.min(360, rightLimit - leftLimit));
  const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), Math.max(low, high));
  const left = clamp(origin.left + width <= rightLimit ? origin.left : origin.right - width, leftLimit, rightLimit - width);
  const below = clamp(origin.bottom + gap, topLimit, bottomLimit);
  const above = clamp(origin.top - gap, topLimit, bottomLimit);
  const belowRoom = bottomLimit - below;
  const aboveRoom = above - topLimit;
  const wanted = Math.max(1, Math.min(320, preferredHeight));
  const useAbove = wanted > belowRoom && (wanted <= aboveRoom || aboveRoom > belowRoom);
  const maxHeight = Math.max(1, Math.min(320, Math.floor(useAbove ? aboveRoom : belowRoom)));
  const top = useAbove ? Math.max(topLimit, above - Math.min(wanted, maxHeight)) : Math.min(below, bottomLimit - maxHeight);
  return { left, top, width, maxHeight, side: useAbove ? "above" : "below" };
}

export function VaultProgressionMenu({ open, items, menuId, originRef, emptyText, onPick, onClose }: VaultProgressionMenuProps) {
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<Placement>();
  const attachPanel = useCallback((element: HTMLDivElement | null) => {
    setPanel(element);
    if (!element) setPlacement(undefined);
  }, []);
  const dismissAndReturn = useCallback(() => {
    onClose();
    const origin = originRef.current;
    if (origin?.isConnected && !origin.disabled) origin.focus({ preventScroll: true });
  }, [onClose, originRef]);

  useEffect(() => {
    if (!open) return undefined;
    const inside = (target: EventTarget | null) => target instanceof Node
      && (panel?.contains(target) || originRef.current?.contains(target));
    const onPointerDown = (event: PointerEvent) => {
      if (!inside(event.target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (inside(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        dismissAndReturn();
      } else onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [dismissAndReturn, open, onClose, originRef, panel]);

  useLayoutEffect(() => {
    if (!open || !panel) return;
    const origin = originRef.current;
    const list = panel.querySelector<HTMLElement>(".cd-vault-menu-items");
    const head = panel.querySelector<HTMLElement>(".cd-vault-menu-head");
    if (!origin || !list || !head) return;
    const main = origin.closest<HTMLElement>("#main-content");
    const frame = () => {
      const box = main?.getBoundingClientRect();
      const right = document.documentElement.clientWidth || window.innerWidth;
      const bottom = document.documentElement.clientHeight || window.innerHeight;
      return { left: Math.max(box?.left ?? 0, 0), top: Math.max(box?.top ?? 0, 0),
        right: Math.min(box?.right ?? right, right), bottom: Math.min(box?.bottom ?? bottom, bottom) };
    };
    let active = true;
    const measure = () => {
      if (!active) return;
      const style = getComputedStyle(panel);
      const px = (value: string) => Number.parseFloat(value) || 0;
      const view = frame();
      // Size the wrapping column before measuring its natural height. The opening animation transforms only paint.
      const anchor = origin.getBoundingClientRect();
      if (view.right <= view.left + 16 || view.bottom <= view.top + 16
        || anchor.bottom <= view.top || anchor.top >= view.bottom || anchor.right <= view.left || anchor.left >= view.right) {
        if (anchor.width || anchor.height) onClose();
        return;
      }
      panel.style.width = `${Math.min(360, view.right - view.left - 16)}px`;
      const chrome = px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth)
        + head.offsetHeight + (head.offsetHeight ? px(style.rowGap) : 0);
      const next = placeVaultProgressionMenu(anchor, Math.ceil(list.scrollHeight + chrome), view);
      setPlacement(prior => prior && (Object.keys(next) as (keyof Placement)[]).every(key => prior[key] === next[key]) ? prior : next);
    };
    const onScroll = (event: Event) => { if (!(event.target instanceof Node && panel.contains(event.target))) measure(); };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(origin);
    observer?.observe(list);
    observer?.observe(head);
    if (main) observer?.observe(main);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, true);
    void document.fonts?.ready.then(measure);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, items, onClose, originRef, panel]);

  // The fixed, hit-tested surface and its close target enter and leave together.
  // Animating this outer box (or retaining an exiting instance) can leave a stale hit region on rapid re-entry.
  if (!open) return null;
  return (
    <div ref={attachPanel} className="cd-vault-menu" data-testid="cd-vault-menu-panel"
      data-presence={placement ? "shown" : "enter"} data-side={placement?.side}
      style={placement ? { left: placement.left, top: placement.top, width: placement.width, maxHeight: placement.maxHeight } : { visibility: "hidden" }}>
      <div className="cd-vault-menu-head">
        <span role="heading" aria-level={3}>Deck の進行</span>
        <button type="button" className="cd-vault-menu-close" aria-label="Deck の進行を閉じる"
          data-testid="cd-vault-menu-close" onClick={dismissAndReturn}>×</button>
      </div>
      <div id={menuId} className="cd-vault-menu-items" role="menu" aria-label="Deck の進行" data-testid="cd-vault-menu">
        {items.length === 0
          ? <p className="hl-muted cd-vault-empty">{emptyText}</p>
          : items.map((item) => <button key={item.id} type="button" role="menuitem" data-testid="cd-vault-item"
            onClick={() => onPick(item)}>
            <span className="cd-vault-title">{item.title}</span>
            <small>{`${item.key ? (parseDrillKey(item.key)?.label ?? item.key) : "キー無し"} · ${item.timeSignature} · ${item.bars} 小節`}</small>
          </button>)}
      </div>
    </div>
  );
}
