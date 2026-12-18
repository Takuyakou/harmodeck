import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown } from "lucide-react";
import midi from "./midi.svg";
import parts from "./capture-pre.svg";
import review from "./capture-review.svg";
import text from "./text.svg";
import batch from "./capture-text-batch.svg";
import empty from "./song-entry.svg";
import library from "./song-list.svg";
import song from "./song-stage.svg";
import bass from "./bass.svg";
import "./sleeve.css";

const art = {
  midi: [midi, "#df774c"], parts: [parts, "#173c3e"], review: [review, "#df774c"],
  text: [text, "#ac513a"], batch: [batch, "#be6743"],
  empty: [empty, "#aaa5c5"], library: [library, "#df774c"], song: [song, "#82aaa2"],
  bass: [bass, "#c75e3f"],
} as const;
type Scene = keyof typeof art;

export function useDropTask() {
  const [task, setTask] = useState({ id: 0, busy: false });
  const serial = useRef(0);
  const pack = useCallback(async (read?: Promise<void>) => {
    const id = ++serial.current;
    setTask({ id, busy: !!read });
    try { await read; }
    finally { if (id === serial.current) setTask({ id, busy: false }); }
  }, []);
  return { task, pack };
}

// Keep the artwork of the source screen while the destination renders behind it.
export function DropSleeve({ scene, over, task }: {
  scene: Scene; over: boolean; task: { id: number; busy: boolean };
}) {
  const [face, setFace] = useState(scene);
  const [phase, setPhase] = useState<"idle" | "open" | "packing" | "waiting" | "leaving">("idle");
  const previous = useRef(task.id);
  useLayoutEffect(() => {
    if (task.id !== previous.current) {
      previous.current = task.id;
      if (phase !== "open") setFace(scene);
      setPhase("packing");
    } else if (over && phase !== "open" && !task.busy) {
      setFace(scene === "text" && document.querySelector("[data-batch-row]") ? "batch" : scene);
      setPhase("open");
    } else if (!over && phase === "open") setPhase("idle");
  }, [over, phase, scene, task.busy, task.id]);

  useLayoutEffect(() => {
    const quiet = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (phase === "packing") {
      const timer = window.setTimeout(() => setPhase("waiting"), quiet ? 0 : 545);
      return () => window.clearTimeout(timer);
    }
    if (phase === "waiting" && !task.busy) setPhase("leaving");
    if (phase === "leaving") {
      const timer = window.setTimeout(() => setPhase("idle"), quiet ? 0 : 295);
      return () => window.clearTimeout(timer);
    }
  }, [phase, task.id, phase === "waiting" && task.busy]);

  const [src, tint] = art[phase === "idle" ? scene : face];
  const packing = phase !== "idle" && phase !== "open";
  return createPortal(<div data-sleeve={phase} aria-hidden={phase === "idle"}
    className={["hd-intake", phase !== "idle" && "visible", packing && "packing",
      phase === "waiting" && "pending", phase === "leaving" && "leaving"].filter(Boolean).join(" ")}
    style={{ "--label": tint } as React.CSSProperties}>
    <div className="landing" role="status" aria-label={packing ? "ファイルを読み込み中" : "ここにドロップ"}>
      <div className="arrival">
        <div className="record hd-disc"><i /></div>
        <img className="print" draggable={false} alt="" src={src}/>
      </div>
      <span className="arrive-icon"><ArrowDown size={20} /></span>
      <span className="reading-rail"><i /></span>
    </div>
  </div>, document.body);
}
