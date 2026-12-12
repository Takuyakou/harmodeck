import { ChevronsUpDown } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { TEMPO_MAX, TEMPO_MIN } from "../../domain/correction/edits";

/**
 * BPM 40–240 (P10.1 §12.1, P10.2 §7). Drag up/down (4px a step, Shift 12px) or the wheel
 * (±1, Shift ±10) changes the number; the value is committed once — when the drag ends,
 * or when the wheel has been still for 400ms. A double-click (or reaching it by keyboard)
 * types: Enter or leaving commits, ↑/↓ ±1 (Shift ±10) commit at once, Esc goes back.
 *
 * V434-RUN C: `look="header"` draws the same box as the header's common BPM (a 30px value box, a small
 * label such as 曲, the monospace number and the ChevronsUpDown mark) and still opens no list.
 */
export function TempoField({ value, onCommit, look, label }: {
  value: number;
  onCommit: (bpm: number) => void;
  /** The header's look: the 30px value box of the app-wide BPM. */
  look?: "header";
  /** The small word at the box's left (曲), shown with `look="header"`. */
  label?: string;
}) {
  const header = look === "header";
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<number>();
  const draftRef = useRef<number>();
  draftRef.current = draft;
  const valueRef = useRef(value);
  valueRef.current = value;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  // Enter and Esc leave the field themselves; the blur that follows must not commit again.
  const skipBlur = useRef(false);
  const drag = useRef<{ y: number; from: number; pointerId: number; moved: boolean }>();
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = editing ? text : String(draft ?? value);
  const clamp = (bpm: number) => Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, bpm));
  const commit = (raw: string) => {
    setEditing(false);
    const bpm = Number(raw.trim());
    if (raw.trim() !== "" && Number.isInteger(bpm) && bpm >= TEMPO_MIN && bpm <= TEMPO_MAX && bpm !== value) onCommit(bpm);
  };
  // The wheel: a native listener so the page does not scroll.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (event: WheelEvent) => {
      if (document.activeElement === input) return;
      const delta = event.deltaY || event.deltaX;
      if (!delta) return;
      event.preventDefault();
      const next = clamp((draftRef.current ?? valueRef.current) + (event.shiftKey ? 10 : 1) * (delta < 0 ? 1 : -1));
      draftRef.current = next;
      setDraft(next);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const bpm = draftRef.current;
        setDraft(undefined);
        if (bpm !== undefined && bpm !== valueRef.current) commitRef.current(bpm);
      }, 400);
    };
    input.addEventListener("wheel", onWheel, { passive: false });
    return () => { input.removeEventListener("wheel", onWheel); clearTimeout(timer); };
  }, []);
  const endDrag = (event: ReactPointerEvent<HTMLInputElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = undefined;
    const bpm = draftRef.current;
    setDraft(undefined);
    if (current.moved && bpm !== undefined && bpm !== value) onCommit(bpm);
  };
  return (
    <label className="lv-cw-tempo" data-look={look}>
      {header ? null : "BPM"}
      <span className="lv-cw-tempo-box" data-editing={editing || undefined}>
        {header && label ? <span className="lv-cw-tempo-label" aria-hidden="true">{label}</span> : null}
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          aria-label="テンポ（BPM）"
          data-testid="correction-tempo"
          value={shown}
          maxLength={3}
          onMouseDown={(event) => { if (!editing) event.preventDefault(); }}
          onPointerDown={(event) => {
            // A press is for dragging (no caret); a double-click types.
            if (editing || event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            drag.current = { y: event.clientY, from: value, pointerId: event.pointerId, moved: false };
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || current.pointerId !== event.pointerId) return;
            const steps = Math.trunc((current.y - event.clientY) / (event.shiftKey ? 12 : 4));
            if (!steps && !current.moved) return;
            current.moved = true;
            setDraft(clamp(current.from + steps));
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={(event) => { const input = event.currentTarget; input.focus(); input.select(); }}
          onFocus={() => { setText(String(value)); setEditing(true); }}
          onChange={(event) => { setEditing(true); setText(event.target.value); }}
          onBlur={() => { if (skipBlur.current) skipBlur.current = false; else commit(text); }}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); commit(text); skipBlur.current = true; event.currentTarget.blur(); }
            else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditing(false); setText(String(value)); skipBlur.current = true; event.currentTarget.blur(); }
            else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              const step = (event.shiftKey ? 10 : 1) * (event.key === "ArrowUp" ? 1 : -1);
              const next = clamp((Number(text) || value) + step);
              setText(String(next));
              if (next !== value) onCommit(next);
            }
          }} autoComplete="off" />
        {header ? <span className="lv-cw-tempo-arrows" aria-hidden="true"><ChevronsUpDown size={16} /></span> : <i aria-hidden="true">↕</i>}
      </span>
    </label>
  );
}
