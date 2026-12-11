import { isBackgroundKeyBlocked } from "../../components/ui/backgroundKeys";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * V433 U26: one row of the Deck list as ↑↓ walk it — a folder's header (with its open state) or a progression.
 * The 「未分類」 heading and an open folder's empty message are not here: they are skipped as before.
 */
export type VaultScreenItem =
  | { readonly kind: "row"; readonly index: number; readonly folderId?: string }
  | { readonly kind: "folder"; readonly id: string; readonly open: boolean };

export interface VaultKeyboardActions<T> {
  visible: readonly T[];
  /** V433 U26: the rows as drawn, top to bottom; ↑↓ stop on the folder headers too. */
  screenItems: readonly VaultScreenItem[];
  enabled: boolean;
  onPlay: (entry: T) => void;
  onOpen: (entry: T) => void;
  onCopy: (entry: T) => void;
  onPin: (entry: T) => void;
  /** P26 C8: Alt+↑ / Alt+↓ moves the chosen row one place (only while 自分で並べた順 can reorder). */
  onMove?: (entry: T, direction: -1 | 1) => void;
  /** V433 U26: Enter / Space, → and ← on a folder header. */
  onFolderToggle?: (id: string) => void;
  /** V433 U26: Shift+F10 / the menu key on a folder header opens its right-click window. */
  onFolderMenu?: (id: string) => void;
  /** P26 C9e: the row chosen when the list opens (the Vault keeps its chosen progression across leaving). */
  initialIndex?: () => number;
}

/**
 * Row selection and window-level shortcuts: / search, ↑↓ select, Alt+↑↓ move, Space play, Enter open, C copy,
 * S favorite. V433 U26: a folder header takes the selection too — Enter / Space opens or closes it, → opens it,
 * ← closes it, and ← on a progression moves to its folder's header; C, S, Space and Alt+↑↓ do nothing there.
 */
export function useVaultKeyboardSelection<T>({ visible, screenItems, enabled, onPlay, onOpen, onCopy, onPin, onMove, onFolderToggle, onFolderMenu, initialIndex }: VaultKeyboardActions<T>) {
  const [selectedIndex, setSelectedIndex] = useState(initialIndex ?? 0);
  const [selectedFolder, setSelectedFolder] = useState<string>();
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedIndex((value) => Math.min(value, Math.max(0, visible.length - 1)));
  }, [visible.length]);

  // The chosen row and the chosen folder are one cursor on screen; it is nothing while neither is drawn.
  const cursor = (() => {
    if (selectedFolder !== undefined) return screenItems.findIndex((item) => item.kind === "folder" && item.id === selectedFolder);
    return screenItems.findIndex((item) => item.kind === "row" && item.index === selectedIndex);
  })();

  const choose = useCallback((item: VaultScreenItem | undefined) => {
    if (!item) return;
    if (item.kind === "folder") { setSelectedFolder(item.id); return; }
    setSelectedFolder(undefined);
    setSelectedIndex(item.index);
  }, []);

  const handleKey = useCallback((event: KeyboardEvent) => {
    if (isBackgroundKeyBlocked(event)) return;
    const target = event.target as HTMLElement | null;
    // V433 FIX3: a key from a row of the Deck's own list (the folder header, which is focusable, or the row
    // itself) belongs to the list. Keys from a control inside a row (the play button, 開いて編集 …) keep the old
    // "inside a button" guard, so their own action is not doubled by the list.
    const onRow = target !== null && target.matches(".lv-vault-row, .lv-folder-row");
    if (target?.closest("input, textarea, select, a") || target?.isContentEditable) return;
    if (!onRow && target?.closest("button, [role='button']")) return;
    if (event.defaultPrevented) return;
    if (event.key === "/") {
      event.preventDefault();
      searchRef.current?.focus();
      return;
    }
    const item = cursor >= 0 ? screenItems[cursor] : undefined;
    if (!enabled || screenItems.length === 0) return;
    const active = item?.kind === "row" ? visible[item.index] : undefined;
    if (item?.kind === "row") {
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && event.altKey && onMove) {
        event.preventDefault();
        onMove(visible[item.index]!, event.key === "ArrowDown" ? 1 : -1);
        return;
      }
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      // V433 U26: Alt+↑↓ on a folder header does nothing (it moves progressions only). On a progression row it still
      // chooses the neighbour when the sort cannot reorder (only 自分で並べた順 moves it, above).
      if (event.altKey && item?.kind === "folder") return;
      event.preventDefault();
      const at = cursor < 0 ? 0 : Math.max(0, Math.min(screenItems.length - 1, cursor + (event.key === "ArrowDown" ? 1 : -1)));
      choose(screenItems[at]);
      return;
    }
    if (event.shiftKey && event.key === "F10" || event.key === "ContextMenu") {
      if (item?.kind === "folder" && onFolderMenu) { event.preventDefault(); onFolderMenu(item.id); }
      return;
    }
    if (!item) return;
    if (item.kind === "folder") {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onFolderToggle?.(item.id); return; }
      if (event.key === "ArrowRight" && !item.open) { event.preventDefault(); onFolderToggle?.(item.id); return; }
      if (event.key === "ArrowLeft" && item.open) { event.preventDefault(); onFolderToggle?.(item.id); return; }
      return;
    }
    if (event.key === "ArrowLeft") {
      // V433 U26: ← on a progression moves to the header of the folder it is in.
      const folderId = item.folderId;
      if (folderId !== undefined && screenItems.some((entry) => entry.kind === "folder" && entry.id === folderId)) {
        event.preventDefault();
        setSelectedFolder(folderId);
      }
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      onPlay(active!);
    } else if (event.key === "Enter") {
      onOpen(active!);
    } else if (event.ctrlKey || event.metaKey || event.altKey) {
      // review #39: Ctrl+C, Ctrl+S and the like are not the Vault's C (copy) and S (favorite).
    } else if (event.key.toLowerCase() === "c") {
      onCopy(active!);
    } else if (event.key.toLowerCase() === "s") {
      onPin(active!);
    }
  }, [choose, cursor, enabled, onCopy, onFolderMenu, onFolderToggle, onMove, onOpen, onPin, onPlay, screenItems, visible]);

  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);

  // A folder that leaves the list (deleted, filtered out) gives the selection back to the progression rows.
  useEffect(() => {
    if (selectedFolder === undefined) return;
    if (!screenItems.some((item) => item.kind === "folder" && item.id === selectedFolder)) setSelectedFolder(undefined);
  }, [screenItems, selectedFolder]);

  /** Choose a progression row from outside (a click, a reorder, a filter): the folder's selection goes. */
  const selectRow = useCallback((index: number) => {
    setSelectedFolder(undefined);
    setSelectedIndex(index);
  }, []);

  return { selectedIndex, selectedFolder, setSelectedIndex: selectRow, setSelectedFolder, searchRef };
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
