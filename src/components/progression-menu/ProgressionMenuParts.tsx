import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useSlidingPick } from "../motion/useSlidingPick";
import { displayChordLabel, displayDegreeLabel } from "../../ui/chordText";
import "./progressionMenu.css";

/**
 * v5.1 progression menus: the parts the Deck, the Voicing Loop's picker and Chord Dojo's 「自分の進行」 share — the
 * record jacket, the list tabs, the row's first chords and the bar range roll. Keys and what a choice does stay with
 * each screen.
 */

/** Eight sleeve palettes: ground, middle, dark, light. */
const PALETTES = [
  ["#a9bfa2", "#608273", "#1d3434", "#f8efcf"], ["#f2d2af", "#d16e4f", "#372e37", "#f5ecce"],
  ["#848cab", "#d4caca", "#302d47", "#fff3cf"], ["#e5dfc8", "#a9af89", "#263c35", "#b95242"],
  ["#a74d40", "#f2b99c", "#482c36", "#ffefd0"], ["#254a59", "#7cb6ba", "#17353c", "#efddac"],
  ["#ceb5c7", "#99657a", "#423546", "#fff0ce"], ["#c7b593", "#614d46", "#292c2a", "#eee4c9"],
] as const;

/** A stable number for a saved progression: the same block always gets the same sleeve, whatever the sort. */
export function jacketIndex(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

function JacketPicture({ index }: { index: number }) {
  const [ground, middle, dark, light] = PALETTES[index % 8]!;
  const motif = (() => {
    switch (index % 8) {
      case 0: return <>{[0, 1, 2].map((i) => <path key={i} d={`M${5 + 14 * i} 58v-${22 + i * 4}q0-12 13-12v8q-6 0-6 6V58Z`} fill={i === 2 ? middle : dark} />)}<circle cx="46" cy="18" r="11" fill={light} /></>;
      case 1: return <>{[0, 1, 2, 3, 4].map((i) => <g key={i}><circle cx={9 + 11.5 * i} cy="33" r="9.5" fill={i % 2 ? dark : middle} /><circle cx={9 + 11.5 * i} cy="33" r="5" fill={light} /></g>)}<path d="M0 49h64M0 53h64" stroke={dark} strokeWidth=".6" /></>;
      case 2: return <><circle cx="46" cy="17" r="9" fill={light} /><path d="M0 47l19-15 10 8 20-13 15 8V64H0Z" fill={dark} />{[0, 1, 2].map((i) => <path key={i} d={`M0 ${50 + i * 4}q13-9 31-1t33-1`} stroke={middle} strokeWidth=".7" fill="none" />)}</>;
      case 3: return <>{[0, 1, 2, 3, 4].map((i) => <rect key={i} x={6 + 11 * i} y={12 + i * 4} width="9" height="28" fill={i % 2 ? middle : dark} />)}<circle cx="47" cy="19" r="8" fill={light} /></>;
      case 4: return <>{[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M-5 ${11 + i * 3}C19-2 34 62 70 36`} stroke={light} strokeWidth="1" fill="none" />)}<circle cx="18" cy="48" r="9" fill={dark} /><circle cx="51" cy="16" r="7" fill={middle} /></>;
      case 5: return <><circle cx="42" cy="21" r="12" fill={light} />{[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M-2 ${24 + i * 3}Q14 ${40 + i * 2} 32 ${32 + i * 2}T66 ${32 + i * 2}V66H-2Z`} fill={i % 3 === 1 ? dark : i % 3 === 2 ? middle : ground} />)}</>;
      case 6: return <>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <ellipse key={i} cx="32" cy="18" rx="7" ry="14" transform={`rotate(${i * 45} 32 32)`} fill={i % 2 ? light : middle} />)}<circle cx="32" cy="32" r="9" fill={dark} /></>;
      default: return <>{[0, 1, 2, 3].map((i) => <path key={i} d={`M${8 + i * 12.5} 11v31a7 7 0 0 1-14 0`} stroke={i % 2 ? dark : light} strokeWidth="6.5" fill="none" />)}<path d="M3 57h58" stroke={dark} strokeWidth=".4" /></>;
    }
  })();
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" fill={ground} />
      {motif}
      <path d="M4 4.5h11M4 6.5h6" stroke={index % 2 ? dark : light} strokeWidth=".9" />
    </svg>
  );
}

/**
 * The record sleeve of one saved progression: `seed` is the saved block's id, so the picture follows the
 * progression across the three screens and across sorts. The disc slides out on hover and keyboard focus (CSS, from
 * the row) and spins only while this progression plays. `children` sits on the sleeve (the row's play button).
 */
/** The sleeve picture alone, for a screen that keeps its own album frame (the Voicing Loop detail). */
export function JacketArt({ seed }: { seed: string }) {
  return <JacketPicture index={jacketIndex(seed)} />;
}

export function ProgressionJacket({ seed, playing = false, size = "row", children }: {
  seed: string;
  playing?: boolean;
  size?: "row" | "detail" | "band";
  children?: ReactNode;
}) {
  const index = jacketIndex(seed);
  return (
    <span className="lv-pm-jacket" data-size={size} data-playing={playing || undefined} data-jacket={index % 8}
      style={{ "--lv-pm-label": PALETTES[index % 8]![3] } as React.CSSProperties}>
      <span className="lv-pm-disc" aria-hidden="true" />
      <span className="lv-pm-sleeve"><JacketPicture index={index} /></span>
      {children}
    </span>
  );
}

export interface MenuTab<T extends string> { value: T; label: string; count: number }

/** The list's tabs (すべて・お気に入り・…): one underline slides to the chosen tab. */
export function MenuTabs<T extends string>({ label, value, tabs, onChange, testId }: {
  label: string;
  value: T;
  tabs: readonly MenuTab<T>[];
  onChange: (value: T) => void;
  testId?: string;
}) {
  const track = useSlidingPick(value);
  return (
    <div ref={track} className="lv-pm-tabs" role="group" aria-label={label} data-testid={testId}>
      {tabs.map((tab) => (
        <button key={tab.value} type="button" aria-pressed={tab.value === value} data-tab={tab.value}
          onClick={() => onChange(tab.value)}>
          {tab.label}<small>{tab.count}</small>
        </button>
      ))}
    </div>
  );
}

/** The row's first chords: four at most, then 「+n」 for the rest (chords, never bars). */
export function RowChords({ labels, roles, degrees, testId }: {
  labels: readonly string[];
  roles?: readonly (string | undefined)[];
  degrees?: readonly (string | undefined)[];
  testId?: string;
}) {
  const shown = labels.slice(0, 4);
  const rest = labels.length - shown.length;
  return (
    <span className="lv-pm-strip" role="img" data-testid={testId}
      aria-label={labels.map(displayChordLabel).join(" → ")}>
      {shown.map((label, index) => (
        <span key={`${label}-${index}`} className="lv-pm-strip-chord" data-fn={roles?.[index] || undefined}>
          {degrees?.[index] ? <small>{displayDegreeLabel(degrees[index]!)}</small> : null}
          <b>{displayChordLabel(label)}</b>
        </span>
      ))}
      {rest > 0 ? <span className="lv-pm-strip-more" aria-hidden="true">+{rest}</span> : null}
    </span>
  );
}

export interface BarRange { start: number; end: number }

/**
 * The detail's bar roll as a range picker: press a bar and drag to the last one (either way); a press is one bar.
 * Bars outside the range are dimmed. Keyboard: ←→ move between bars, Enter/Space choose one bar, Shift+←→ grow or
 * shrink the range from the bar the range started on. `first` is the bar number the roll starts at.
 */
export function BarRangeRoll({ first, bars, chordsOfBar, range, current, onChange, label, testId }: {
  first: number;
  bars: number;
  chordsOfBar: (bar: number) => readonly string[];
  range?: BarRange;
  /** The bar a playback is on (highlighted), if any. */
  current?: number;
  onChange: (range: BarRange) => void;
  label: string;
  testId?: string;
}) {
  const cells = Array.from({ length: bars }, (_, index) => first + index);
  const drag = useRef<{ anchor: number; pointerId: number }>();
  const anchor = useRef<number>();
  const [focusBar, setFocusBar] = useState(range?.start ?? first);
  const refs = useRef(new Map<number, HTMLButtonElement>());
  const inside = (bar: number) => !range || (bar >= range.start && bar <= range.end);
  const barAt = (x: number, y: number) => {
    const element = typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null;
    const value = element?.closest<HTMLElement>("[data-bar]")?.dataset.bar;
    return value === undefined ? undefined : Number(value);
  };
  const choose = (from: number, to: number) => onChange({ start: Math.min(from, to), end: Math.max(from, to) });
  const onPointerDown = (bar: number) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    drag.current = { anchor: bar, pointerId: event.pointerId };
    anchor.current = bar;
    event.currentTarget.parentElement?.setPointerCapture?.(event.pointerId);
    choose(bar, bar);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const bar = barAt(event.clientX, event.clientY);
    if (bar !== undefined) choose(current.anchor, bar);
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const move = (bar: number) => {
    const next = Math.max(first, Math.min(first + bars - 1, bar));
    setFocusBar(next);
    refs.current.get(next)?.focus({ preventScroll: true });
    return next;
  };
  const onKeyDown = (bar: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      const next = move(bar + (event.key === "ArrowRight" ? 1 : -1));
      if (event.shiftKey) choose(anchor.current ?? range?.start ?? bar, next);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      move(event.key === "Home" ? first : first + bars - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      anchor.current = bar;
      choose(bar, bar);
    }
  };
  return (
    <div className="lv-pm-roll" role="group" aria-label={label} data-testid={testId}
      onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
      {cells.map((bar) => {
        const chords = chordsOfBar(bar);
        return (
          <button key={bar} ref={(element) => { if (element) refs.current.set(bar, element); else refs.current.delete(bar); }}
            type="button" className="lv-pm-bar" data-bar={bar} data-inside={inside(bar) || undefined}
            data-current={current === bar || undefined}
            data-edge={range && bar === range.start ? (bar === range.end ? "both" : "start") : range && bar === range.end ? "end" : undefined}
            tabIndex={bar === focusBar ? 0 : -1}
            aria-pressed={Boolean(range) && inside(bar)}
            aria-label={`${bar}小節${chords.length ? `（${chords.map(displayChordLabel).join("・")}）` : ""}`}
            onPointerDown={onPointerDown(bar)} onKeyDown={onKeyDown(bar)} onFocus={() => setFocusBar(bar)}>
            <span className="lv-pm-bar-lines" aria-hidden="true">{chords.slice(0, 3).map((chord, index) => <i key={index} />)}</span>
            <span className="lv-pm-bar-chord" aria-hidden="true">{chords.length ? displayChordLabel(chords[0]!) : "—"}</span>
            <span className="lv-pm-bar-number" aria-hidden="true">{bar}</span>
          </button>
        );
      })}
    </div>
  );
}
