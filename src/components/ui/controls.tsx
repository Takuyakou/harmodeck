// P8.9 shared controls. Styles: src/styles/components.css.
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Presence } from "../motion/Presence";
import { ChevronDownIcon } from "../icons";
import { HoverTip } from "./HoverTip";

/** Hover / keyboard-focus tooltip (0.12 s). The child is described by the tip. */
export function Tooltip({ content, children }: { content: string; children: ReactElement<{ "aria-describedby"?: string }> }) {
  const id = useId();
  const child = isValidElement(children) ? cloneElement(children, { "aria-describedby": id }) : children;
  return (
    <span className="lv-tooltip-anchor">
      {child}
      <span id={id} role="tooltip" className="lv-tooltip">{content}</span>
    </span>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
  /** V411-02 §R5: the option's own `data-testid` (the workspace's mode and zoom rows). */
  testId?: string;
  /** V411-02 §R5: the option's own accessible name, when the words on the button are not enough. */
  ariaLabel?: string;
  /** V430-FIX1c §1: extra `data-*` attributes for the button (e.g. `data-review-rating`). */
  data?: Readonly<Record<`data-${string}`, string>>;
  /** V430-FIX1c §1: named description for the button (`aria-description`). */
  description?: string;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly SegmentOption<T>[];
  /**
   * V430-FIX1c §1: the chosen value; leave it out when nothing is chosen yet. Then no option is
   * checked, the pill is hidden, and the first usable button keeps the group's tab stop.
   */
  value?: T;
  onChange: (value: T) => void;
  className?: string;
  /**
   * V430-FIX1c §1: mark the group for the full-width layout (`data-fill`; the shared CSS is
   * `display: flex; width: 100%` and `flex: 1 1 0`, e.g. the Bass practice 楽器 rows).
   */
  fill?: boolean;
  /**
   * V411-01 §2-2: `native` keeps each option's browser `title`; `styled` swaps it for the shared hover chip
   * (`HoverTip`), so the header's ピアノ／エレピ read like the rest of the app.
   */
  tooltip?: "native" | "styled";
  /** Where the styled chip sits; defaults to below the option. */
  tipPlacement?: "top" | "bottom";
  /**
   * V430-REL2d §1: `compact` is the same switch at the 32px height of a narrow row that has to line up with
   * something else (the Voicing Loop's 判定 beside its 32px marks). Defaults to `default`; the shape, the
   * sliding ground and the motion are the same.
   */
  size?: "default" | "compact";
}

/** Single-choice radio group; ←→ (and ↑↓, Home, End) move and select. */
export function SegmentedControl<T extends string>({
  className = "",
  fill = false,
  label,
  onChange,
  options,
  value,
  tooltip = "native",
  tipPlacement = "bottom",
  size = "default",
}: SegmentedControlProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number } | undefined>();
  const enabled = options.map((option, index) => (option.disabled ? -1 : index)).filter((index) => index >= 0);
  const styled = tooltip === "styled";
  const checkedIndex = options.findIndex((option) => value !== undefined && option.value === value);
  // V430-FIX1c §1: with no value, the first usable option keeps the tab stop (so Tab, then ←→, enter the group).
  const tabStop = checkedIndex >= 0 ? checkedIndex : enabled[0];

  const measure = useCallback(() => {
    const idx = options.findIndex((option) => option.value === value);
    const active = idx >= 0 ? refs.current[idx] : null;
    if (!active) { setPill(undefined); return; }
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    setPill((prev) => (prev && prev.left === left && prev.width === width ? prev : { left, width }));
  }, [options, value]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => measure());
    observer.observe(group);
    return () => observer.disconnect();
  }, [measure]);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const position = enabled.indexOf(index);
    let next: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = enabled[(position + 1) % enabled.length];
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = enabled[(position - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") next = enabled[0];
    else if (event.key === "End") next = enabled[enabled.length - 1];
    if (next === undefined) return;
    event.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  const pillStyle: CSSProperties | undefined = pill && pill.width > 0
    ? { width: `${pill.width}px`, transform: `translateX(${pill.left}px)` }
    : undefined;

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className={`lv-segmented ${className}`}
      data-value={value}
      data-size={size === "compact" ? "compact" : undefined}
      data-fill={fill ? "true" : undefined}
      data-has-pill={pillStyle ? "true" : undefined}
    >
      {pillStyle ? <span aria-hidden="true" data-segment-pill className="lv-segment-pill" style={pillStyle} /> : null}
      {options.map((option, index) => {
        const checked = option.value === value;
        const tip = styled ? option.title : undefined;
        return (
          <button
            key={option.value}
            ref={(element) => { refs.current[index] = element; }}
            type="button"
            {...option.data}
            role="radio"
            aria-checked={checked}
            aria-label={option.ariaLabel}
            aria-description={option.description}
            data-testid={option.testId}
            data-value={option.value}
            tabIndex={index === tabStop ? 0 : -1}
            disabled={option.disabled}
            className={`lv-segment${tip ? " lv-tip-host" : ""}`}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
          >
            {option.label}
            {tip ? <HoverTip placement={tipPlacement} end={index === options.length - 1}>{tip}</HoverTip> : null}
          </button>
        );
      })}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string;
}

/** Native <select> with the P8.9 look (keyboard and screen-reader behavior stay native). */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className = "", wrapperClassName = "", children, ...props },
  ref,
) {
  return (
    <span className={`lv-select ${wrapperClassName}`}>
      <select ref={ref} {...props} className={className}>{children}</select>
      <ChevronDownIcon size={14} />
    </span>
  );
});

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Toggle chips set this; it maps to aria-pressed and the teal selected look. */
  selected?: boolean;
}

/** Tag / filter chip. Selected chips are teal. */
export function Chip({ className = "", selected, type = "button", ...props }: ChipProps) {
  return <button {...props} type={type} aria-pressed={selected} className={`lv-chip ${className}`} />;
}

export interface ProgressBarProps {
  label: string;
  value: number;
  max?: number;
  /** `accent` for progress, `record` (logo yellow) for practice records. */
  tone?: "accent" | "record";
  className?: string;
}

export function ProgressBar({ className = "", label, max = 100, tone = "accent", value }: ProgressBarProps) {
  const clamped = Math.min(max, Math.max(0, value));
  const percent = max > 0 ? (clamped / max) * 100 : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={clamped}
      data-tone={tone}
      className={`lv-progress ${className}`}
    >
      <div className="lv-progress-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

export interface PopoverProps {
  /** Renders the trigger; spread the given props onto a button. */
  trigger: (props: { "aria-expanded": boolean; "aria-controls": string; onClick: () => void }) => ReactNode;
  children: ReactNode;
  label: string;
  className?: string;
  defaultOpen?: boolean;
  /** Controlled open state (the caller closes it after adding a tag, for example). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** P26 C3 R9-2: a pill's full text shows on hover and on focus, not only on a press. */
  openOnHover?: boolean;
  /** P26 C7k: render in the top layer (portal to body, position: fixed) so a scrolling pane cannot clip it. */
  topLayer?: boolean;
  /** Keep inline menus mounted for the shared entry and exit motion. */
  animateInline?: boolean;
}

/**
 * P26 C7k: where a top-layer panel goes. Below the trigger, left edges aligned, 6px apart; above the
 * trigger when it does not fit below; kept 8px inside the window left and right.
 */
export function placeTopLayerPopover(
  trigger: { top: number; bottom: number; left: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): { top: number; left: number } {
  const below = trigger.bottom + 6;
  const top = below + size.height > viewport.height ? trigger.top - 6 - size.height : below;
  const left = Math.max(8, Math.min(trigger.left, viewport.width - 8 - size.width));
  return { top, left };
}

/** One button opens a small panel (e.g. volume). Esc or an outside click closes it and focus returns to the trigger. */
export function Popover({ children, className = "", defaultOpen = false, label, trigger, open: controlledOpen, onOpenChange, openOnHover = false, topLayer = false, animateInline = false }: PopoverProps) {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean | ((current: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    if (controlledOpen === undefined) setInnerOpen(value);
    onOpenChange?.(value);
  };
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!anchorRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !topLayer) { setPlace(null); return undefined; }
    const anchor = anchorRef.current?.querySelector<HTMLElement>("[aria-controls]") ?? anchorRef.current;
    const panel = panelRef.current;
    if (anchor && panel) {
      setPlace(placeTopLayerPopover(
        anchor.getBoundingClientRect(),
        { width: panel.offsetWidth, height: panel.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ));
    }
    const close = (event: Event) => {
      if (event.type === "scroll" && panelRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, topLayer]);

  function onKeyDown(event: KeyboardEvent<HTMLSpanElement>) {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    anchorRef.current?.querySelector<HTMLElement>("[aria-controls]")?.focus();
  }

  return (
    <span
      ref={anchorRef}
      className="lv-popover-anchor"
      onKeyDown={onKeyDown}
      {...(openOnHover ? {
        onPointerEnter: () => setOpen(true),
        onPointerLeave: () => setOpen(false),
        onFocus: () => setOpen(true),
        onBlur: (event: FocusEvent<HTMLSpanElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); },
      } : {})}
    >
      {trigger({ "aria-expanded": open, "aria-controls": id, onClick: () => setOpen((current) => !current) })}
      {animateInline && !topLayer ? (
        <Presence show={open} exitMs={120}>
          {({ state, onTransitionEnd }) => (
            <div id={id} role="dialog" aria-label={label} className={`lv-popover lv-motion-pop ${className}`}
              data-presence={state} onTransitionEnd={onTransitionEnd}
              ref={node => { if (node) node.inert = !open; }}>
              {children}
            </div>
          )}
        </Presence>
      ) : open && !topLayer ? (
        <div id={id} role="dialog" aria-label={label} className={`lv-popover ${className}`}>
          {children}
        </div>
      ) : null}
      {open && topLayer ? createPortal(
        <div
          ref={panelRef}
          id={id}
          role="dialog"
          aria-label={label}
          className={`lv-popover ${className}`}
          data-top-layer=""
          style={{ position: "fixed", top: place?.top ?? 0, left: place?.left ?? 0, right: "auto" }}
        >
          {children}
        </div>,
        document.body,
      ) : null}
    </span>
  );
}

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role" | "aria-checked"> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name. Use `aria-labelledby` instead when a visible label sits beside the switch. */
  label?: string;
}

/** On / off switch (role="switch"). Space and Enter toggle it, as on any button. */
export function Switch({ checked, onChange, label, className = "", type = "button", onClick, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type={type}
      role="switch"
      aria-checked={checked}
      aria-label={label ?? props["aria-label"]}
      className={`lv-switch ${className}`}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onChange(!checked);
      }}
    />
  );
}

/** A key cap, e.g. <Kbd>Ctrl K</Kbd>. */
export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <kbd className={`lv-kbd ${className}`}>{children}</kbd>;
}

/** The one "this is sounding now" mark: three bars. Decorative; the caller supplies the text. */
export function PlayingMark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`lv-playing-mark ${className}`} data-testid="playing-mark">
      <i /><i /><i />
    </span>
  );
}
