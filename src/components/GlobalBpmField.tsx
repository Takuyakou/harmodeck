import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { GLOBAL_BPM_MAX, GLOBAL_BPM_MIN } from "../audio/globalBpmPreference";
import { useGlobalBpm } from "./GlobalBpmProvider";
import { Button, HoverTip } from "./ui";

const PRESETS = [40, 80, 100, 120, 140] as const;
/** The second row's step buttons, left to right. */
const STEPS = [
  { label: "−10", ariaLabel: "10 下げる", delta: -10 },
  { label: "−5", ariaLabel: "5 下げる", delta: -5 },
  { label: "+5", ariaLabel: "5 上げる", delta: 5 },
  { label: "+10", ariaLabel: "10 上げる", delta: 10 },
] as const;
/** A press that moves less than this is a click. */
const DRAG_START_PX = 3;
/** Each this many pixels up (down) while dragging is +1 (−1). */
const PX_PER_BPM = 4;

/** P23-05: the one app-wide BPM in the header. Wheel, drag up/down, keys, a list of presets, or type a number. */
export function GlobalBpmField({ songPractice = false }: { songPractice?: boolean } = {}) {
  const { bpm, setBpm, nudgeBpm, songBpm, bindTempo } = useGlobalBpm();
  return <TempoField bindTempo={bindTempo} bpm={bpm} setBpm={setBpm} nudgeBpm={nudgeBpm} songBpm={songBpm} songPractice={songPractice} />;
}

/** Shared interaction without changing who owns a practice's BPM or what a tempo change means to its session. */
export function PracticeBpmField({ bpm, onChange, min, max, disabled, testId, showGestureTip }: {
  readonly bpm: number;
  readonly onChange: (bpm: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
  readonly testId: string;
  readonly showGestureTip?: boolean;
}) {
  return <TempoField bpm={bpm} setBpm={onChange} min={min} max={max} disabled={disabled} practiceId={testId} showGestureTip={showGestureTip} />;
}

function TempoField({
  bindTempo, bpm, setBpm, nudgeBpm, songBpm, songPractice, practiceId, showGestureTip = true, disabled = false, min = GLOBAL_BPM_MIN, max = GLOBAL_BPM_MAX,
}: {
  bindTempo?: (open: () => void) => () => void;
  bpm: number; setBpm: (bpm: number) => void; nudgeBpm?: (delta: number) => void; songBpm?: number; songPractice?: boolean;
  practiceId?: string; showGestureTip?: boolean; disabled?: boolean; min?: number; max?: number;
}) {
  const id = practiceId ?? "global-bpm";
  const label = practiceId ? "BPM" : "共通 BPM";
  const rootRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const errorTimer = useRef<number | null>(null);
  const gesture = useRef<{ pointerId: number; startY: number; startBpm: number; lastBpm: number; dragging: boolean }>();
  const finishing = useRef(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => bindTempo?.(() => {
    if (disabled) return;
    valueRef.current?.focus({ preventScroll: true });
    setOpen(true);
  }), [bindTempo, disabled]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [inputError, setInputError] = useState(false);
  const [roll, setRoll] = useState<{ dir: "up" | "down"; tick: number }>();
  const rollTimer = useRef<number | null>(null);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const changeRef = useRef(setBpm);
  changeRef.current = setBpm;
  const clamp = (value: number) => Math.max(min, Math.min(max, Math.round(value)));
  function change(value: number) {
    const next = clamp(value);
    if (disabled || next === bpmRef.current) return;
    if (practiceId) bpmRef.current = next;
    changeRef.current(next);
  }
  function nudge(delta: number) {
    if (nudgeBpm) nudgeBpm(delta);
    else change(bpmRef.current + delta);
  }

  useEffect(() => () => {
    if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
    if (errorTimer.current !== null) window.clearTimeout(errorTimer.current);
  }, []);

  const triggerRoll = (dir: "up" | "down") => {
    if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
    setRoll((prev) => ({ dir, tick: (prev?.tick ?? 0) + 1 }));
    rollTimer.current = window.setTimeout(() => {
      rollTimer.current = null;
      setRoll(undefined);
    }, 130);
  };

  const backToValue = () => valueRef.current?.focus();

  // The wheel needs a non-passive listener so the page does not scroll.
  useEffect(() => {
    const field = valueRef.current;
    if (!field || editing || disabled) return undefined;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault();
      const delta = (event.deltaY < 0 ? 1 : -1) * (event.shiftKey ? 5 : 1);
      const next = clamp(bpmRef.current + delta);
      if (next !== bpmRef.current) triggerRoll(next > bpmRef.current ? "up" : "down");
      nudge(delta);
    };
    field.addEventListener("wheel", wheel, { passive: false });
    return () => field.removeEventListener("wheel", wheel);
  // Local owners are read through changeRef so a new callback does not rebind the wheel for every beat.
  }, [editing, disabled, min, max, nudgeBpm, practiceId]);

  useLayoutEffect(() => {
    if (!practiceId || !open || disabled) return;
    const place = () => {
      const anchor = valueRef.current?.getBoundingClientRect();
      const panel = popoverRef.current;
      if (!anchor || !panel) return;
      const below = window.innerHeight - anchor.bottom;
      const above = anchor.top;
      const gap = 8;
      const up = below < panel.offsetHeight + gap * 2 && above > below;
      const left = Math.max(gap, Math.min(anchor.left, window.innerWidth - panel.offsetWidth - gap));
      panel.style.left = `${left}px`;
      panel.style.top = up ? "auto" : `${anchor.bottom + gap}px`;
      panel.style.bottom = up ? `${window.innerHeight - anchor.top + gap}px` : "auto";
      panel.style.maxHeight = `${Math.max(0, (up ? above : below) - gap * 2)}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [disabled, open, practiceId]);

  useEffect(() => {
    if (!disabled) return;
    gesture.current = undefined;
    setOpen(false);
    setEditing(false);
  }, [disabled]);

  // While the list is open, a press outside the field closes it.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (editing || disabled || event.button !== 0) return;
    gesture.current = { pointerId: event.pointerId, startY: event.clientY, startBpm: bpm, lastBpm: bpm, dragging: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const distance = current.startY - event.clientY;
    if (!current.dragging && Math.abs(distance) < DRAG_START_PX) return;
    current.dragging = true;
    event.preventDefault();
    const next = clamp(current.startBpm + Math.trunc(distance / PX_PER_BPM));
    if (next !== current.lastBpm) {
      triggerRoll(next > current.lastBpm ? "up" : "down");
      current.lastBpm = next;
    }
    change(next);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    gesture.current = undefined;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!current.dragging && event.type === "pointerup") setOpen(value => !value);
  }

  useLayoutEffect(() => {
    if (!inputError) return undefined;
    const useCompactSlot = () => practiceId === undefined && document.documentElement.dataset.appSkin === "paper"
      && document.querySelector(".p29-master") !== null;
    const place = () => {
      const root = rootRef.current, panel = errorRef.current;
      if (!root || !panel) return;
      const anchor = root.getBoundingClientRect();
      const gap = 6;
      const below = window.innerHeight - anchor.bottom;
      const above = anchor.top;
      // Measure the original field-local fallback with its own layout, including when resizing from the shell slot.
      panel.removeAttribute("data-header-gap");
      panel.removeAttribute("data-header-compact");
      panel.style.setProperty("--lv-tempo-error-x", (Math.max(gap, Math.min(anchor.left, window.innerWidth - panel.offsetWidth - gap)) - anchor.left) + "px");
      panel.style.setProperty("--lv-tempo-error-y", below < panel.offsetHeight + gap && above > below ? -(panel.offsetHeight + gap) + "px" : anchor.height + gap + "px");
      const header = practiceId === undefined ? root.closest(".lv-app-header") : null;
      const leading = header?.querySelector(".lv-app-header-leading");
      const controls = header?.querySelector("[data-global-actions]");
      const headerBox = header?.getBoundingClientRect();
      const leadingBox = leading?.getBoundingClientRect();
      if (!headerBox || !leadingBox || !leading || headerBox.height < 44) return;
      const contentRight = Array.from(leading.children).reduce((edge, child) => {
        const box = child.getBoundingClientRect();
        return box.height > 0 && box.width > 0 ? Math.max(edge, box.right) : edge;
      }, leadingBox.left);
      const availableRight = Math.min(leadingBox.right, controls?.getBoundingClientRect().left ?? leadingBox.right);
      const regularWidth = Math.floor(Math.min(326, availableRight - contentRight - gap * 2));
      const compact = regularWidth < 112;
      if (compact && (!controls || !useCompactSlot())) return;
      const inset = compact ? 3 : gap;
      const end = availableRight - inset;
      const width = compact ? Math.floor(end - contentRight - inset) : regularWidth;
      if (width <= 0) return;
      panel.style.setProperty("--lv-tempo-error-header-x", `${end - width - anchor.left}px`);
      panel.style.setProperty("--lv-tempo-error-header-y", `${headerBox.top + headerBox.height / 2 - anchor.top}px`);
      panel.style.setProperty("--lv-tempo-error-header-width", `${width}px`);
      panel.toggleAttribute("data-header-compact", compact);
      panel.setAttribute("data-header-gap", "");
      if (compact) {
        // Keep the tighter measured slot only when the full, unbroken
        // range and both instruction lines fit between the real title, controls and shell edges.
        const box = panel.getBoundingClientRect();
        const fits = box.left >= contentRight + inset - 0.5 && box.right <= availableRight - inset + 0.5
          && box.top >= headerBox.top + 1 && box.bottom <= headerBox.bottom - 1
          && panel.scrollWidth <= panel.clientWidth + 1;
        if (!fits) {
          panel.removeAttribute("data-header-gap");
          panel.removeAttribute("data-header-compact");
        }
      }
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const leading = useCompactSlot() ? rootRef.current?.closest(".lv-app-header")?.querySelector(".lv-app-header-leading") : undefined;
    const observer = leading && typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : undefined;
    if (observer && leading) {
      observer.observe(leading);
      for (const child of leading.children) observer.observe(child);
    }
    let disposed = false;
    if (leading) void document.fonts?.ready.then(() => { if (!disposed) place(); });
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [inputError, open, disabled, practiceId]);

  function startEdit() {
    if (errorTimer.current !== null) window.clearTimeout(errorTimer.current);
    errorTimer.current = null;
    setInputError(false);
    setOpen(false);
    setDraft(String(bpm));
    finishing.current = false;
    setEditing(true);
  }

  function finishEdit(apply: boolean, returnFocus = true) {
    if (finishing.current) return;
    finishing.current = true;
    const parsed = Number(draft);
    if (apply && draft.trim() && Number.isFinite(parsed)) change(parsed);
    else if (apply) {
      if (errorTimer.current !== null) window.clearTimeout(errorTimer.current);
      setInputError(true);
      errorTimer.current = window.setTimeout(() => { errorTimer.current = null; setInputError(false); }, 3500);
    }
    setEditing(false);
    // The value comes back on the next render; put the cursor on it then.
    if (returnFocus) requestAnimationFrame(backToValue);
  }

  function valueKey(event: KeyboardEvent<HTMLDivElement>) {
    if (editing || disabled) return;
    const step = event.shiftKey ? 5 : 1;
    const actions: Record<string, () => void> = {
      ArrowUp: () => nudge(step),
      ArrowDown: () => nudge(-step),
      PageUp: () => nudge(10),
      PageDown: () => nudge(-10),
      Home: () => change(min),
      End: () => change(max),
      Enter: () => setOpen(value => !value),
      " ": () => setOpen(value => !value),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    if (practiceId) event.stopPropagation();
    action();
  }

  function groupKey(event: KeyboardEvent<HTMLDivElement>) {
    if (practiceId && event.target === valueRef.current && event.key !== "Tab" && event.key !== "Escape") event.stopPropagation();
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    backToValue();
  }

  const showSong = songBpm !== undefined && songBpm !== bpm;

  return (
    <div ref={rootRef} className="lv-global-bpm" role="group" aria-label={practiceId ? "練習のテンポ" : label} data-testid={id} onKeyDown={groupKey}>
      {showSong ? (
        <button
          type="button"
          className="lv-global-bpm-song lv-tip-host"
          data-testid="global-bpm-song"
          aria-label={`曲の BPM ${songBpm} に合わせる`}
          onClick={() => setBpm(songBpm)}
        >
          曲 {songBpm}
          <HoverTip placement="bottom">押すと、この曲の BPM にします</HoverTip>
        </button>
      ) : null}

      <div className="lv-global-bpm-stepper">
      <button type="button" className="lv-global-bpm-nudge" data-testid={`${id}-down`} tabIndex={-1}
        aria-label="BPM を1下げる" disabled={disabled || bpm <= min} onClick={() => nudge(-1)}>−</button>
      <div
        ref={valueRef}
        className="lv-global-bpm-value lv-tip-host"
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        data-testid={`${id}-value`}
        aria-label={label}
        aria-describedby={inputError && !open && !disabled ? id + "-field-error" : undefined}
        aria-disabled={disabled || undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={bpm}
        aria-haspopup="dialog"
        data-open={open || undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={() => { gesture.current = undefined; }}
        onDoubleClick={() => { if (!editing && !disabled) startEdit(); }}
        onKeyDown={valueKey}
      >
        {editing ? (
          <input
            ref={inputRef}
            className="lv-global-bpm-input"
            data-testid={`${id}-input`}
            inputMode="numeric"
            aria-label={`${label} を入力`}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onBlur={() => finishEdit(true, !practiceId)}
            onKeyDown={event => {
              if (practiceId && event.key !== "Tab") event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                finishEdit(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                finishEdit(false);
              }
            }} autoComplete="off" />
        ) : (
          <b key={roll ? `roll-${roll.tick}` : "idle"} className="lv-global-bpm-number" data-roll={roll?.dir}>{bpm}</b>
        )}
        <span className="lv-global-bpm-label" aria-hidden="true">BPM</span>
        {/* Dense practice screens can keep the gesture instructions in the preset panel only. */}
        {showGestureTip && !open && !editing && !inputError && !disabled ? <HoverTip>{songPractice ? "共通 BPM・曲の速さは練習画面で変更" : "ドラッグ・ホイールで変える"}</HoverTip> : null}
      </div>
      <button type="button" className="lv-global-bpm-nudge" data-testid={`${id}-up`} tabIndex={-1}
        aria-label="BPM を1上げる" disabled={disabled || bpm >= max} onClick={() => nudge(1)}>＋</button>
      </div>

      {inputError && !open && !disabled ? (
        <p ref={errorRef} id={id + "-field-error"} data-testid={id + "-field-error"} className="lv-tempo-field-error" role="alert">
          <span>BPM<span data-bpm-error-gap>{" "}</span>は<span data-bpm-error-gap>{" "}</span>{min}〜{max}</span>
          <span> の数値を入力</span>
          <span>してください。</span>
        </p>
      ) : null}
      {open && !disabled ? (
        <div ref={popoverRef}
          className={practiceId ? "lv-global-bpm-popover lv-popover lv-practice-bpm-popover" : "lv-global-bpm-popover"}
          role="dialog" aria-label={`${label} を選ぶ`} data-testid={`${id}-popover`}>
          <div className="lv-global-bpm-presets" data-row="presets">
            {PRESETS.filter(preset => preset >= min && preset <= max).map(preset => (
              <Button
                key={preset}
                variant="neutral"
                size="sm"
                aria-pressed={bpm === preset}
                onClick={() => {
                  change(preset);
                  setOpen(false);
                  backToValue();
                }}
              >
                {preset}
              </Button>
            ))}
          </div>
          {/* V434-RUN D: the five presets keep one row; the four steps get the second row, the ends aligned. */}
          <div className="lv-global-bpm-presets" data-row="steps">
            {STEPS.map(step => (
              <Button key={step.delta} variant="neutral" size="sm" aria-label={step.ariaLabel} onClick={() => nudge(step.delta)}>{step.label}</Button>
            ))}
          </div>
          <p className="lv-global-bpm-hint">
            ホイール：1 ずつ（Shift で 5 ずつ）／上下にドラッグ／ダブルクリックで数字を入力。
          </p>
        </div>
      ) : null}
    </div>
  );
}
