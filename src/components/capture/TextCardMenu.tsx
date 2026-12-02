import { useEffect, useRef } from "react";

/** P24-07 item 3: the chosen card's small menu (delete only). */
export function TextCardMenu({ x, y, cardStart, onDelete, onClose }: {
  readonly x: number;
  readonly y: number;
  readonly cardStart: number;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);
  const left = Math.max(8, Math.min(x, window.innerWidth - 180));
  const top = Math.max(8, Math.min(y, window.innerHeight - 80));
  return <div ref={ref} role="menu" aria-label="カードの操作" className="lv-cw-card-menu" data-testid="text-card-menu"
    style={{ left, top, minWidth: 140, maxWidth: 180 }}>
    <button type="button" role="menuitem" className="lv-cw-menu-item" data-danger
      style={{ color: "#ee6b73" }} onClick={() => { onDelete(); onClose(); }}>
      <span>削除</span>
    </button>
    <span className="sr-only">{`card ${cardStart}`}</span>
  </div>;
}
