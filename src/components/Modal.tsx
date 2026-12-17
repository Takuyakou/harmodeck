import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  type TransitionEvent as ReactTransitionEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type { PresenceState } from "./motion/Presence";

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

let bodyLockCount = 0;
let previousBodyOverflow = "";

interface ModalStackEntry {
  setIsTop: (isTop: boolean) => void;
}

const modalStack: ModalStackEntry[] = [];
const openCountListeners = new Set<() => void>();

function updateModalStack() {
  const top = modalStack[modalStack.length - 1];
  for (const entry of modalStack) {
    entry.setIsTop(entry === top);
  }
  for (const listener of openCountListeners) listener();
}

/** True while any Modal is open (used to move toasts away from dialog buttons). */
export function useAnyModalOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      openCountListeners.add(listener);
      return () => openCountListeners.delete(listener);
    },
    () => modalStack.length > 0,
    () => false,
  );
}

export interface ModalProps {
  children: ReactNode;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  ariaBusy?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Explicit workflow handoff at focus release; otherwise return to the original invoker. */
  restoreFocusTarget?: () => HTMLElement | null | undefined;
  closeOnBackdrop?: boolean;
  panelClassName?: string;
  layerClassName?: string;
  /** P26 C12n: set by a Presence wrapper so the window can be seen leaving; omit for the old immediate close. */
  presence?: PresenceState;
  /** P26 C12n: the backdrop's leaving transition (the same one that removes the window). */
  onPresenceTransitionEnd?: (event: ReactTransitionEvent<HTMLDivElement>) => void;
  /** review #39: a window with its own look (backdrop and panel drawn by layerClassName / panelClassName alone). */
  unstyled?: boolean;
}

export function Modal({
  children,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaBusy,
  initialFocusRef,
  restoreFocusTarget,
  closeOnBackdrop = true,
  panelClassName = "w-full max-w-lg",
  layerClassName = "z-50",
  presence,
  onPresenceTransitionEnd,
  unstyled = false,
}: ModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isTop, setIsTop] = useState(true);
  const leaving = presence === "exit";
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const restoreFocusTargetRef = useRef(restoreFocusTarget);
  restoreFocusTargetRef.current = restoreFocusTarget;

  useLayoutEffect(() => {
    const entry = { setIsTop };
    modalStack.push(entry);
    updateModalStack();

    return () => {
      const index = modalStack.indexOf(entry);
      if (index >= 0) {
        modalStack.splice(index, 1);
      }
      updateModalStack();
    };
  }, []);

  useLayoutEffect(() => {
    if (backdropRef.current) {
      backdropRef.current.inert = !isTop;
    }
  }, [isTop]);

  // P26 C12n: with a Presence, the focus and the scroll lock are released when the leaving motion starts;
  // review #39: and taken again when the window is opened again during that motion.
  useEffect(() => {
    if (leaving) return undefined;
    const panel = dialogRef.current;
    if (panel) delete panel.dataset.exitFocusHandoff;
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    if (bodyLockCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    bodyLockCount += 1;

    const target = initialFocusRef?.current
      ?? dialogRef.current?.querySelector<HTMLElement>("[data-autofocus], " + focusableSelector)
      ?? dialogRef.current;
    target?.focus();

    return () => {
      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
      const requested = restoreFocusTargetRef.current?.();
      const restore = requested?.isConnected ? requested : previouslyFocused;
      // Only successful explicit workflows may accept Escape in their new form
      // while this already released confirmation is still visually fading away.
      if (panel && requested && restore === requested) panel.dataset.exitFocusHandoff = "true";
      if (restore?.isConnected) restore.focus();
    };
  }, [initialFocusRef, leaving]);

  // review #39: the one Esc for every window — the top one only, also when the focus is not inside it yet (a drop
  // opens a window from the drop zone). A part inside the window that stops its own Esc keeps it.
  useEffect(() => {
    if (!isTop) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
      // V433: a window that this same press opened (a part's Escape opened it, and this listener was registered
      // before the press reached the window) must not be closed by that press. The part that handled it says so.
      if (event.defaultPrevented) return;
      // Inside the panel, handleKeyDown has it (and stops it there, as before).
      if (event.target instanceof Node && dialogRef.current?.contains(event.target)) return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isTop]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== "Tab") {
      return;
    }

    const focusable = getFocusableElements(dialogRef.current);
    if (focusable.length === 0) {
      event.preventDefault();
      dialogRef.current?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const modal = (
    <div
      ref={backdropRef}
      className={unstyled ? layerClassName : `fixed inset-0 ${layerClassName} grid place-items-center overflow-y-auto overscroll-contain bg-black/70 px-4 py-6`}
      data-modal-backdrop
      data-presence={presence}
      onTransitionEnd={onPresenceTransitionEnd}
      aria-hidden={isTop ? undefined : "true"}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal={isTop ? "true" : undefined}
        aria-label={ariaLabel ?? (ariaLabelledBy ? undefined : "ダイアログ")}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-busy={ariaBusy || undefined}
        data-presence={presence}
        className={unstyled ? panelClassName : `overscroll-contain rounded-[var(--lv-radius-panel)] border border-transparent bg-[var(--lv-surface)] shadow-[var(--lv-modal-shadow)] ${panelClassName}`}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return [...container.querySelectorAll<HTMLElement>(focusableSelector)]
    .filter((element) => !element.hasAttribute("hidden") && element.getAttribute("aria-hidden") !== "true");
}
