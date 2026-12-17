/**
 * A dialog that is open over the screen: the screen's own keys wait until it closes. A small panel that can stay
 * open beside the screen (`.lv-popover`, e.g. the 条件 panel) does not count, so the screen's keys keep working.
 */
const OPEN_DIALOG = "[role='dialog']:not(.lv-popover), [role='alertdialog'], [aria-modal='true']";

/**
 * review #29: the one check every screen's own key handler makes first. A screen does nothing with a key while a
 * dialog is open over it, or while the IME is still composing (a Backspace that edits the composition is not a
 * delete).
 */
export function isBackgroundKeyBlocked(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229 || document.querySelector(OPEN_DIALOG) !== null;
}

/** For the focused, already authorized continuation form only: a released
 * visual exit may not swallow Escape. Other dialogs and IME still lock it. */
export function canCancelAfterModalHandoff(event: KeyboardEvent, form: HTMLElement | null): boolean {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return false;
  if (!isBackgroundKeyBlocked(event)) return true;
  if (!(event.target instanceof Node) || !form?.contains(event.target) || !form.contains(document.activeElement)) return false;
  const open = [...document.querySelectorAll<HTMLElement>(OPEN_DIALOG)];
  return open.length === 1 && open[0]?.dataset.presence === "exit" && open[0]?.dataset.exitFocusHandoff === "true";
}
