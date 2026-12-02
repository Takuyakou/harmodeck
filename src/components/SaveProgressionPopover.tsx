import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import type { AppCopy } from "../i18n";
import { Check, ChevronDown, Save, X } from "lucide-react";
import { Button, HoverTip, useSaveButtonState } from "./ui";
import { Presence } from "./motion/Presence";

interface SaveProgressionPopoverProps {
  initialTitle: string;
  defaultNextAction: string;
  copy: AppCopy;
  requestOpen?: () => boolean;
  /** V410-01: a new save is not a human's explicit verification any more (`userVerified: false`). */
  onCreate: (title: string, nextAction: string, userVerified: boolean) => boolean;
  onSaved: () => void;
  /** A line under the dialog's title (the correction workspace: what saving makes final). */
  note?: string;
  /** The primary button's words (default 「Vaultに保存」). */
  primaryLabel?: string;
  /** V410-01: only shown when the song has separators (「区切りごとに保存（n個）」). */
  menuExtras?: readonly { label: ReactNode; onSelect: () => void; testId?: string }[];
  /** P23-16 W3: the title kept by the screen (the save box's 名前); the dialog's title field edits the same value. */
  title?: string;
  onTitleChange?: (title: string) => void;
  /** P23-16 W3: the primary button cannot be pressed (an empty name); the reason is its hover chip. */
  primaryDisabledReason?: string;
}

const inputClass = "lv-save-input w-full rounded border border-[var(--lv-border-strong)] bg-[var(--lv-bg)] px-3 py-2 text-sm text-[var(--lv-text)] outline-none";
const floatingGutter = 8;
const menuWidth = 224;
const panelWidth = 352;
const EXIT_MS = 120;

interface FloatingPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

function initialFloatingPosition(): FloatingPosition {
  const viewportHeight = typeof window === "undefined" ? 720 : window.innerHeight;
  return {
    left: floatingGutter,
    top: floatingGutter,
    width: menuWidth,
    maxHeight: Math.max(1, viewportHeight - floatingGutter * 2),
  };
}

export function SaveProgressionPopover({
  initialTitle,
  defaultNextAction,
  copy,
  requestOpen,
  onCreate,
  onSaved,
  note,
  primaryLabel,
  menuExtras = [],
  title: heldTitle,
  onTitleChange,
  primaryDisabledReason,
}: SaveProgressionPopoverProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const saveBtn = useSaveButtonState();
  const [ownTitle, setOwnTitle] = useState(initialTitle);
  const title = heldTitle ?? ownTitle;
  const setTitle = (next: string) => { if (onTitleChange) onTitleChange(next); else setOwnTitle(next); };
  const rootRef = useRef<HTMLDivElement>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLFormElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const restoreFocusRef = useRef<HTMLButtonElement>();
  const componentId = useId();
  const menuId = `${componentId}-menu`;
  const [floatingPosition, setFloatingPosition] = useState(initialFloatingPosition);
  const panelId = `${componentId}-panel`;
  const panelTitleId = `${componentId}-panel-title`;

  const isOpen = menuOpen || panelOpen;
  const hasMenu = menuExtras.length > 0;

  useEffect(() => {
    if (!isOpen) return undefined;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      const insideTrigger = rootRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      const insidePanel = panelRef.current?.contains(target);
      if (!insideTrigger && !insideMenu && !insidePanel) {
        close(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const updateFloatingPosition = useCallback(() => {
    const anchor = rootRef.current;
    const floating = menuOpen ? menuRef.current : panelRef.current;
    if (!anchor || !floating) return;

    const next = calculateFloatingPosition(
      anchor,
      floating,
      menuOpen ? menuWidth : panelWidth,
    );
    setFloatingPosition((current) => sameFloatingPosition(current, next) ? current : next);
  }, [menuOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    updateFloatingPosition();
    window.addEventListener("resize", updateFloatingPosition);
    window.addEventListener("scroll", updateFloatingPosition, { capture: true, passive: true });
    return () => {
      window.removeEventListener("resize", updateFloatingPosition);
      window.removeEventListener("scroll", updateFloatingPosition, true);
    };
  }, [isOpen, menuOpen, panelOpen, updateFloatingPosition]);

  // The popover mounts inside Presence one render after `open`, so the node's own ref places it and takes focus.
  const attachMenu = useCallback((node: HTMLDivElement | null) => {
    menuRef.current = node;
    if (!node) return;
    updateFloatingPosition();
    node.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [updateFloatingPosition]);
  const attachPanel = useCallback((node: HTMLFormElement | null) => {
    panelRef.current = node;
    if (!node) return;
    updateFloatingPosition();
    titleInputRef.current?.focus();
    titleInputRef.current?.select();
  }, [updateFloatingPosition]);

  function close(restoreFocus: boolean) {
    setMenuOpen(false);
    setPanelOpen(false);
    if (restoreFocus) {
      restoreFocusRef.current?.focus();
    }
  }

  function openNew() {
    if (requestOpen && !requestOpen()) return;
    restoreFocusRef.current = primaryButtonRef.current ?? undefined;
    if (heldTitle === undefined) setOwnTitle(initialTitle);
    setMenuOpen(false);
    setPanelOpen(true);
  }

  function toggleMenu() {
    if (!menuOpen && requestOpen && !requestOpen()) return;
    restoreFocusRef.current = menuButtonRef.current ?? undefined;
    setPanelOpen(false);
    setMenuOpen((open) => !open);
  }

  function save() {
    if (!title.trim()) return;
    // P8.9-04: the next-action field is gone from the UI; new Ideas still get the default (data-retention contract).
    // V410-01: the 確認済み checkbox is gone, so this is explicitly a save without a human's confirmation.
    if (onCreate(title.trim(), defaultNextAction.trim(), false)) {
      saveBtn.succeed();
      onSaved();
      close(true);
    }
  }

  function handleFormKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      event.preventDefault();
      return;
    }
    if (!event.ctrlKey) return;
    event.preventDefault();
    save();
  }

  const canSave = title.trim().length > 0;

  return (
    <div ref={rootRef} className="relative inline-flex" data-save-progression-root>
      <Button
        ref={primaryButtonRef}
        variant="primary"
        size="sm"
        className={`min-h-10 px-3 lv-tip-host ${hasMenu ? "rounded-r-none" : ""}`}
        data-save-state={saveBtn.state}
        aria-haspopup="dialog"
        aria-controls={panelOpen ? panelId : undefined}
        aria-expanded={panelOpen}
        disabled={Boolean(primaryDisabledReason)}
        onClick={openNew}
      >
        {saveBtn.state === "busy" ? <><span className="lv-save-spin" aria-hidden="true" /><span>保存中…</span></>
          : saveBtn.state === "done" ? <><Check aria-hidden="true" size={16} /><span>保存しました</span></>
          : <><Save aria-hidden="true" size={16} />{primaryLabel ?? copy.capture.saveToVault}</>}
        {primaryDisabledReason ? <HoverTip placement="top">{primaryDisabledReason}</HoverTip> : null}
      </Button>
      {hasMenu ? (
        <Button
          ref={menuButtonRef}
          variant="primary"
          size="sm"
          className="min-h-10 rounded-l-none border-l border-stone-950/30 !px-2 lv-tip-host"
          aria-label={copy.capture.saveMenu}
          aria-haspopup="menu"
          aria-controls={menuOpen ? menuId : undefined}
          aria-expanded={menuOpen}
          onClick={toggleMenu}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (!menuOpen) toggleMenu();
            }
          }}
        >
          <ChevronDown aria-hidden="true" size={16} />
          <HoverTip placement="top">{copy.capture.saveMenu}</HoverTip>
        </Button>
      ) : null}

      <Presence show={menuOpen} exitMs={EXIT_MS}>
        {(presence) => (
          <div
            ref={attachMenu}
            id={menuId}
            role="menu"
            aria-label={copy.capture.saveMenu}
            className="lv-save-menu fixed z-40 overflow-y-auto p-1"
            style={floatingPosition}
            data-presence={presence.state}
            onTransitionEnd={presence.onTransitionEnd}
            onKeyDown={(event) => {
              const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const direction = event.key === "ArrowDown" ? 1 : -1;
                items[(index + direction + items.length) % items.length]?.focus();
              }
            }}
          >
            {menuExtras.map((item, index) => (
              <button
                key={index}
                type="button"
                role="menuitem"
                className="lv-save-menu-item"
                data-testid={item.testId}
                onClick={() => { setMenuOpen(false); item.onSelect(); }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </Presence>

      <Presence show={panelOpen} exitMs={EXIT_MS}>
        {(presence) => (
          <form
            ref={attachPanel}
            id={panelId}
            role="dialog"
            aria-modal="false"
            aria-labelledby={panelTitleId}
            className="lv-save-panel fixed z-50 overflow-y-auto"
            style={floatingPosition}
            data-presence={presence.state}
            onTransitionEnd={presence.onTransitionEnd}
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
            onKeyDown={handleFormKeyDown}
          >
            <div className="lv-save-panel-head">
              <h3 id={panelTitleId}>{copy.capture.createIdea}</h3>
              <button type="button" className="lv-save-close lv-tip-host" aria-label="閉じる" onClick={() => close(true)}>
                <X aria-hidden="true" size={16} />
                <HoverTip end>閉じる</HoverTip>
              </button>
            </div>
            {note ? <p className="lv-save-note" data-testid="save-progression-note">{note}</p> : null}

            <label className="lv-save-field">
              {copy.common.title}
              <input
                ref={titleInputRef}
                name="progression-title"
                autoComplete="off"
                className={`${inputClass} mt-2`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>

            <div className="lv-save-actions">
              <button type="button" className="lv-save-cancel" onClick={() => close(true)}>
                {copy.common.cancel}
              </button>
              <button type="submit" disabled={!canSave} className="lv-save-submit">
                <Save aria-hidden="true" size={16} />
                {copy.capture.save}
              </button>
            </div>
          </form>
        )}
      </Presence>
    </div>
  );
}

function calculateFloatingPosition(
  anchorElement: HTMLElement,
  floatingElement: HTMLElement,
  preferredWidth: number,
): FloatingPosition {
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const anchor = anchorElement.getBoundingClientRect();
  const boundary = anchorElement.closest("main")?.getBoundingClientRect();
  const boundaryLeft = Math.max(
    floatingGutter,
    boundary ? boundary.left + floatingGutter : floatingGutter,
  );
  const boundaryRight = Math.min(
    viewportWidth - floatingGutter,
    boundary ? boundary.right - floatingGutter : viewportWidth - floatingGutter,
  );
  const availableWidth = Math.max(1, boundaryRight - boundaryLeft);
  const width = Math.min(preferredWidth, availableWidth);
  const left = clamp(
    anchor.right - width,
    boundaryLeft,
    Math.max(boundaryLeft, boundaryRight - width),
  );
  const maxHeight = Math.max(1, viewportHeight - floatingGutter * 2);
  const floatingBounds = floatingElement.getBoundingClientRect();
  const renderedHeight = Math.min(
    Math.max(floatingBounds.height, floatingElement.scrollHeight),
    maxHeight,
  );
  const below = anchor.bottom + floatingGutter;
  const top = below + renderedHeight <= viewportHeight - floatingGutter
    ? below
    : Math.max(floatingGutter, anchor.top - renderedHeight - floatingGutter);

  return { left, top, width, maxHeight };
}

function sameFloatingPosition(left: FloatingPosition, right: FloatingPosition): boolean {
  return left.left === right.left
    && left.top === right.top
    && left.width === right.width
    && left.maxHeight === right.maxHeight;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
