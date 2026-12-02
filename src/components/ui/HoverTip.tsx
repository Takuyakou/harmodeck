import type { ReactNode } from "react";

export interface HoverTipProps {
  readonly children: ReactNode;
  /** Below the host (the header's default) or above it. */
  readonly placement?: "top" | "bottom";
  /** Line the chip up with the host's right edge (a control at the row's end). */
  readonly end?: boolean;
  /** Line the chip up with the host's left edge (a control at the window's or row's start). */
  readonly start?: boolean;
  readonly className?: string;
}

/**
 * V410-01: one hover chip for every control, in place of the Windows `title`. The host element carries
 * `lv-tip-host`; the chip fades in on hover and on keyboard focus, and never catches the pointer. Its words live
 * in `data-tip` (drawn by `::after`), so a button's own text is never widened by the chip.
 */
export function HoverTip({ children, placement = "bottom", end = false, start = false, className }: HoverTipProps) {
  return (
    <span
      className={[
        "lv-tip",
        placement === "top" ? "lv-tip-top" : "lv-tip-bottom",
        end ? "lv-tip-end" : "",
        start ? "lv-tip-start" : "",
        className ?? "",
      ].filter(Boolean).join(" ")}
      aria-hidden="true"
      data-tip={children}
    />
  );
}
