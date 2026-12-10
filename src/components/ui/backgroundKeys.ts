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
