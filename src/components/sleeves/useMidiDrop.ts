import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

export function useMidiDrop(enabled: boolean, read: (files: File[] | string[]) => Promise<void>) {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(read);
  useLayoutEffect(() => { latest.current = read; }, [read]);

  useEffect(() => {
    if (!enabled) setDragging(false);
    if ("__TAURI_INTERNALS__" in window) {
      if (!enabled) return;
      // WebView2 intercepts OS drops before the DOM sees them. Listen only while
      // the active file import surface owns the window.
      let disposed = false;
      let unlisten: (() => void) | undefined;
      void getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (disposed) return;
        setDragging(payload.type === "enter" || payload.type === "over");
        if (payload.type === "drop") void latest.current(payload.paths);
      }).then(stop => {
        if (disposed) stop();
        else unlisten = stop;
      }).catch(() => { if (!disposed) setDragging(false); });
      return () => { disposed = true; unlisten?.(); };
    }

    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = enabled ? "copy" : "none";
      if (enabled) setDragging(true);
    };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setDragging(false); };
    const drop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      setDragging(false);
      if (enabled) void latest.current(Array.from(event.dataTransfer.files));
    };
    window.addEventListener("dragenter", over);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", over);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [enabled]);
  return dragging && enabled;
}
