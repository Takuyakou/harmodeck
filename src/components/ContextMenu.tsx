import { useEffect, useRef, type ReactNode } from "react";

/**
 * The right-click window (the Vault's rows and folders; V432-1 U14: Custom Drill's cards too). It opens at the
 * pointer, stays inside the window, and closes on Escape or a press outside it.
 */
export interface ContextMenuEntry {
  label: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}
export type ContextMenuItem = ContextMenuEntry | { separator: true };

export function ContextMenu({ x, y, items, onClose, closeOnScroll = false, testId = "vault-context-menu" }: {
  x: number;
  y: number;
  items: readonly ContextMenuItem[];
  onClose: () => void;
  /** Custom Drill's card menu also closes on a scroll or a resize, like its 「…」 menu. */
  closeOnScroll?: boolean;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const away = () => onClose();
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", key);
    if (closeOnScroll) { window.addEventListener("scroll", away, true); window.addEventListener("resize", away); }
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", away);
    };
  }, [onClose, closeOnScroll]);
  const box = ref.current?.getBoundingClientRect();
  const left = box ? Math.max(8, Math.min(x, window.innerWidth - box.width - 10)) : x;
  const top = box ? Math.max(8, Math.min(y, window.innerHeight - box.height - 10)) : y;
  return (
    <div ref={ref} className="lv-vault-ctx" role="menu" style={{ left, top }} data-testid={testId}>
      {items.map((item, index) => "separator" in item
        ? <div key={`sep-${index}`} className="lv-vault-ctx-sep" role="separator" />
        : <button key={index} type="button" role="menuitem" className="lv-vault-ctx-item" data-danger={item.danger || undefined} disabled={item.disabled} onClick={() => { onClose(); item.onSelect(); }}>
            <span>{item.label}</span>{item.hint ? <small>{item.hint}</small> : null}
          </button>)}
    </div>
  );
}
