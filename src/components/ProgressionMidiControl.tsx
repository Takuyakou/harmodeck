import type { ToastFn } from "./notifications";
import {
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { FileMusic, GripVertical } from "lucide-react";
import type { ProgressionMidiExportResult } from "../domain/midiExport";
import {
  prepareProgressionDragFile,
  sanitizeProgressionMidiFileName,
  saveProgressionMidi,
  type PreparedProgressionMidiDragFile,
  type ProgressionMidiSaveResult,
} from "../midiExport/fileService";
import {
  startPreparedProgressionMidiDrag,
  type NativeProgressionMidiDragResult,
} from "../midiExport/nativeDrag";
import { Button, HoverTip } from "./ui";

const DRAG_THRESHOLD_PX = 6;
/** P26 R14: the fixed ghost is ~154px wide; keep that plus an 8px margin inside the window. */
const GHOST_VIEWPORT_WIDTH = 176;
const GHOST_VIEWPORT_HEIGHT = 52;

export interface ProgressionMidiControlActions {
  /** V410-01: the clicked save names the file after the progression (`<name>.mid`). */
  save(
    result: ProgressionMidiExportResult,
    fileName?: string,
  ): Promise<ProgressionMidiSaveResult>;
  prepare(
    result: ProgressionMidiExportResult,
    fileName?: string,
  ): Promise<PreparedProgressionMidiDragFile>;
  startDrag(
    prepared: PreparedProgressionMidiDragFile,
  ): Promise<NativeProgressionMidiDragResult>;
}

interface ProgressionMidiControlProps {
  result?: ProgressionMidiExportResult;
  disabledReason?: string;
  setToast: ToastFn;
  actions?: ProgressionMidiControlActions;
  /** P23-09 T3: the Home's 「MIDI を DAW へ」; a labelled control leaves out the voicing note beside it. */
  label?: string;
  /** P23-15b N2: the name this control goes by where it is used; the long sentence by default. */
  ariaLabel?: string;
  /** P26 C9f: the DAW receives `<name>.mid` (sanitised); the drag label shows that name. */
  progressionName?: string;
  /** V410-01: the Home keeps the row on one line; its status words stay for screen readers only. */
  compactStatus?: boolean;
}

interface PointerGesture {
  pointerId: number;
  startX: number;
  startY: number;
  held: boolean;
  dragStarted: boolean;
  target: HTMLButtonElement;
  prepared: Promise<
    | { ok: true; artifact: PreparedProgressionMidiDragFile }
    | { ok: false; error: unknown }
  >;
}

const defaultActions: ProgressionMidiControlActions = {
  // V410-01: bridge by position so the file name reaches the dialog, not the dependency argument.
  save: (result, fileName) => saveProgressionMidi(result, undefined, fileName),
  prepare: prepareProgressionDragFile,
  startDrag: startPreparedProgressionMidiDrag,
};

export function ProgressionMidiControl({
  actions = defaultActions,
  disabledReason,
  result,
  setToast,
  label,
  ariaLabel,
  progressionName,
  compactStatus = false,
}: ProgressionMidiControlProps) {
  const [state, setState] = useState<
    "idle" | "preparing" | "dragging" | "saving"
  >("idle");
  // P26 R14 A: a small MIDI ghost follows the pointer while the native drag is prepared/under way.
  const [ghost, setGhost] = useState<{ x: number; y: number }>();
  const [inlineError, setInlineError] = useState<string>();
  // P26 C9f: the name of the file the DAW receives, once the prepare call has answered.
  const [preparedName, setPreparedName] = useState<string>();
  const fileName = sanitizeProgressionMidiFileName(progressionName ?? "");
  const dragFileName = preparedName ?? fileName;
  const statusId = useId();
  const gesture = useRef<PointerGesture>();
  const suppressClick = useRef(false);
  const disabled = !result || Boolean(disabledReason) || state !== "idle";
  const accessibleName = "このコード進行をMIDIとして保存。ドラッグするとDAWへ追加できます。";
  const tooltip = "ドラッグしてDAWへ・クリックしてMIDI保存";
  const statusText = state === "preparing"
    ? ("MIDIを準備中")
    : state === "saving"
      ? ("保存先を選択中")
      : undefined;
  const dragging = state === "preparing" || state === "dragging";

  async function save() {
    if (!result || disabledReason || state !== "idle") return;
    setInlineError(undefined);
    setState("saving");
    try {
      const saved = await actions.save(result, fileName);
      if (saved.status === "saved") {
        setToast("MIDIファイルを保存しました。", "success");
      }
    } catch {
      const message = "MIDIを保存できませんでした。保存先と権限を確認してください。";
      setInlineError(message);
      setToast(message, "error");
    } finally {
      setState("idle");
    }
  }

  function beginPointerGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!result || disabledReason || state !== "idle" || event.button !== 0) return;
    const prepared = actions.prepare(result, fileName).then(
      (artifact) => {
        setPreparedName(artifact.fileName);
        return { ok: true as const, artifact };
      },
      (error: unknown) => ({ ok: false as const, error }),
    );
    gesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      held: true,
      dragStarted: false,
      target: event.currentTarget,
      prepared,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function continuePointerGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (
      !current
      || current.pointerId !== event.pointerId
      || !current.held
    ) {
      return;
    }
    if (current.dragStarted) {
      setGhost({ x: event.clientX, y: event.clientY });
      return;
    }
    const distance = Math.hypot(
      event.clientX - current.startX,
      event.clientY - current.startY,
    );
    if (distance < DRAG_THRESHOLD_PX) return;
    current.dragStarted = true;
    suppressClick.current = true;
    setGhost({ x: event.clientX, y: event.clientY });
    setState("preparing");
    setInlineError(undefined);
    void runNativeDrag(current);
  }

  async function runNativeDrag(current: PointerGesture) {
    const prepared = await current.prepared;
    if (!current.held) {
      setState("idle");
      return;
    }
    if (!prepared.ok) {
      showDragError();
      return;
    }
    setState("dragging");
    // P26 C7c: once the OS drag starts, pointer moves stop; hide the in-app ghost and let the dashed button
    // carry the state until the drop resolves.
    // P26 C7i: the gesture ends here too, since the OS drag may swallow the pointerup; a later pointermove
    // must not bring the ghost back.
    finishGesture(current);
    setGhost(undefined);
    try {
      const dragResult = await actions.startDrag(prepared.artifact);
      if (dragResult.status === "error") {
        showDragError();
        return;
      }
    } catch {
      showDragError();
      return;
    } finally {
      finishGesture(current);
      setGhost(undefined);
      setState("idle");
    }
  }

  function finishGesture(current: PointerGesture) {
    current.held = false;
    if (gesture.current === current) gesture.current = undefined;
    if (current.target.hasPointerCapture?.(current.pointerId)) {
      current.target.releasePointerCapture(current.pointerId);
    }
  }

  function showDragError() {
    const message = "DAWへのドラッグを開始できませんでした。クリックしてMIDI保存をお試しください。";
    setInlineError(message);
    setToast(message, "error");
    setState("idle");
  }

  function endPointerGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId === event.pointerId) {
      gesture.current.held = false;
    }
    setGhost(undefined);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-2" data-midi-export-control data-dragging={dragging ? "true" : undefined}>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="lv-midi-export-button lv-tip-host cursor-grab active:cursor-grabbing"
        aria-label={ariaLabel ?? accessibleName}
        aria-describedby={statusId}
        disabled={disabled}
        onPointerDown={beginPointerGesture}
        onPointerMove={continuePointerGesture}
        onPointerUp={endPointerGesture}
        onPointerCancel={endPointerGesture}
        onClick={(event) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            event.preventDefault();
            return;
          }
          void save();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <FileMusic aria-hidden="true" size={16} />
        <span className="lv-midi-export-label">{label ?? "MIDI"}</span>
        <GripVertical aria-hidden="true" size={16} />
        <HoverTip placement="top">{disabledReason ?? tooltip}</HoverTip>
      </Button>
      {result && !label ? (
        <span className="whitespace-nowrap text-xs text-[var(--lv-text-muted)]">
          {voicingLabel(result.voicingSummary)}
        </span>
      ) : null}
      <span
        id={statusId}
        className={compactStatus
          ? "sr-only"
          : `min-w-0 text-xs ${inlineError ? "text-[var(--lv-danger)]" : "text-[var(--lv-text-muted)]"}`}
        aria-live="polite"
        role={inlineError ? "alert" : "status"}
      >
        {inlineError ?? (dragging ? "" : statusText ?? disabledReason)}
      </span>
      {ghost ? (
        <span
          className="lv-midi-drag-ghost"
          style={{
            left: typeof window === "undefined" ? ghost.x + 14 : Math.max(8, Math.min(ghost.x + 14, window.innerWidth - GHOST_VIEWPORT_WIDTH)),
            top: typeof window === "undefined" ? ghost.y + 12 : Math.max(8, Math.min(ghost.y + 12, window.innerHeight - GHOST_VIEWPORT_HEIGHT)),
          }}
          aria-hidden="true"
        >
          <span className="lv-midi-drag-ghost-badge">MIDI</span>
          <span className="lv-midi-drag-ghost-name" data-testid="midi-drag-ghost-name">{dragFileName}</span>
        </span>
      ) : null}
    </div>
  );
}

function voicingLabel(
  source: ProgressionMidiExportResult["voicingSummary"],
): string {
  const labels = {
        saved: "保存ボイシング",
        edited: "編集ボイシング",
        generated: "自動ボイシング",
        mixed: "混在ボイシング",
      };
  return labels[source];
}
