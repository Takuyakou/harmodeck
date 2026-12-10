import { isBackgroundKeyBlocked } from "../../components/ui/backgroundKeys";
import { useCallback, useEffect, useRef, useState } from "react";

export interface VaultKeyboardActions<T> {
  visible: readonly T[];
  /** V432-2 U17: the `visible` indices of the progression rows on screen, top to bottom (↑↓ walk these). */
  screenOrder: readonly number[];
  enabled: boolean;
  onPlay: (entry: T) => void;
  onOpen: (entry: T) => void;
  onCopy: (entry: T) => void;
  onPin: (entry: T) => void;
  /** P26 C8: Alt+↑ / Alt+↓ moves the chosen row one place (only while 自分で並べた順 can reorder). */
  onMove?: (entry: T, direction: -1 | 1) => void;
  /** P26 C9e: the row chosen when the list opens (the Vault keeps its chosen progression across leaving). */
  initialIndex?: () => number;
}

/** Row selection and window-level shortcuts: / search, ↑↓ select, Alt+↑↓ move, Space play, Enter open, C copy, S favorite. */
export function useVaultKeyboardSelection<T>({ visible, screenOrder, enabled, onPlay, onOpen, onCopy, onPin, onMove, initialIndex }: VaultKeyboardActions<T>) {
  const [selectedIndex, setSelectedIndex] = useState(initialIndex ?? 0);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedIndex((value) => Math.min(value, Math.max(0, visible.length - 1)));
  }, [visible.length]);

  const handleKey = useCallback((event: KeyboardEvent) => {
    if (isBackgroundKeyBlocked(event)) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, button, a, [role='button']") || target?.isContentEditable) return;
    if (event.key === "/") {
      event.preventDefault();
      searchRef.current?.focus();
      return;
    }
    const active = visible[selectedIndex];
    if (!enabled || (!active && screenOrder.length === 0)) return;
    const shownAt = screenOrder.indexOf(selectedIndex);
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && event.altKey && onMove) {
      if (!active) return;
      event.preventDefault();
      onMove(active, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      // V432-2 U17: one row up or down on screen, stopping at the ends; a choice not on screen starts at the top row.
      const next = shownAt < 0 ? screenOrder[0]
        : screenOrder[Math.max(0, Math.min(screenOrder.length - 1, shownAt + (event.key === "ArrowDown" ? 1 : -1)))];
      if (next !== undefined) setSelectedIndex(next);
    } else if (!active || shownAt < 0) {
      // V432-2 U17: a progression not on screen (inside a closed folder) takes no Space, Enter, C or S.
    } else if (event.key === " ") {
      event.preventDefault();
      onPlay(active);
    } else if (event.key === "Enter") {
      onOpen(active);
    } else if (event.ctrlKey || event.metaKey || event.altKey) {
      // review #39: Ctrl+C, Ctrl+S and the like are not the Vault's C (copy) and S (favorite).
    } else if (event.key.toLowerCase() === "c") {
      onCopy(active);
    } else if (event.key.toLowerCase() === "s") {
      onPin(active);
    }
  }, [enabled, onCopy, onMove, onOpen, onPin, onPlay, screenOrder, selectedIndex, visible]);

  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);

  return { selectedIndex, setSelectedIndex, searchRef };
}

/** Fixed-height virtual window that keeps the keyboard-selected row in view. */
export function useVirtualRowWindow(count: number, selectedIndex: number, rowHeight: number, viewportHeight: number, overscan = 6) {
  const [scrollTop, setScrollTop] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(count, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rowTop = selectedIndex * rowHeight;
    const rowBottom = rowTop + rowHeight;
    if (rowTop < viewport.scrollTop) viewport.scrollTop = rowTop;
    else if (rowBottom > viewport.scrollTop + viewportHeight) {
      viewport.scrollTop = rowBottom - viewportHeight;
    }
  }, [rowHeight, selectedIndex, viewportHeight]);

  return { viewportRef, start, end, onScroll: (event: { currentTarget: HTMLElement }) => setScrollTop(event.currentTarget.scrollTop) };
}
