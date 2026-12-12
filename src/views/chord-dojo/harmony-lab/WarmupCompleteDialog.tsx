import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../components/Modal";
import { Button } from "../../../components/ui";
import "./harmonyLab.css";

export interface WarmupCompleteDialogProps {
  readonly kind: "ten-triads" | "circle-of-fifths" | "loop24";
  readonly title: string;
  readonly subtitle?: string;
  readonly count?: number;
  readonly unit?: string;
  readonly keys?: readonly string[];
  readonly heading?: string;
  readonly items?: readonly { readonly label: string; readonly minor?: boolean }[];
  readonly onAgain: () => void;
  readonly onNext: () => void;
  readonly onClose: () => void;
}

/** V440: the one-a-day "12 keys complete" dialog, shared by both warm-ups. */
export function WarmupCompleteDialog({ kind, title, subtitle, count: total = 120, unit = "トライアド", keys, heading, items, onAgain, onNext, onClose }: WarmupCompleteDialogProps) {
  const id = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const [count, setCount] = useState(0);
  const [reduce] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);

  useEffect(() => {
    if (reduce) {
      setCount(total);
      return undefined;
    }
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 1_200);
      setCount(Math.round(total * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduce, total]);

  useEffect(() => {
    if (reduce) return undefined;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return undefined;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    const colors = ["#f2c14e", "#42d8c6", "#f59e0b", "#8bd7ff", "#ffffff", "#a78bfa"];
    const pieces = Array.from({ length: 96 }, (_, index) => {
      const wave = index % 4;
      const origin = wave === 0
        ? { x: canvas.width / 2, y: canvas.height / 2 }
        : wave === 1
          ? { x: 0, y: canvas.height * 0.45 }
          : wave === 2
            ? { x: canvas.width, y: canvas.height * 0.45 }
            : { x: canvas.width / 2, y: 0 };
      const angle = (index / 96) * Math.PI * 2;
      const speed = 2 + (index % 5) * 0.8;
      return {
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed + (wave === 1 ? 2 : wave === 2 ? -2 : 0),
        vy: Math.sin(angle) * speed + (wave === 0 ? -1.5 : 0.8),
        size: 3 + (index % 4),
        color: colors[index % colors.length]!,
        spin: (index % 10) / 10,
        delay: wave * 380,
      };
    });
    let frame = 0;
    const started = performance.now();
    const draw = (now: number) => {
      const elapsed = now - started;
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (const piece of pieces) {
        if (elapsed < piece.delay) continue;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.vy += 0.012;
        if (piece.y > canvas.height + 30) piece.y = -20;
        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(now / 500 + piece.spin);
        context.fillStyle = piece.color;
        context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 1.8);
        context.restore();
      }
      if (elapsed < 3_200) frame = requestAnimationFrame(draw);
      else context.clearRect(0, 0, canvas.width, canvas.height);
    };
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [reduce]);

  return (
    <Modal
      onClose={onClose}
      ariaLabelledBy={`${id}-title`}
      ariaDescribedBy={`${id}-sub`}
      layerClassName="tt-modal-overlay"
      panelClassName="tt-dialog"
      initialFocusRef={primaryRef}
    >
      {!reduce ? <canvas ref={canvasRef} className="tt-confetti" aria-hidden="true" /> : null}
      <div className="tt-dialog-inner">
        <button type="button" className="tt-dialog-close" aria-label="閉じる" onClick={onClose}><X size={20} /></button>
        <span className="tt-dialog-kick" data-kind={kind}>{kind === "ten-triads" ? "10トライアドウォームアップ" : kind === "loop24" ? "24調ループ" : "5度圏ウォームアップ"}</span>
        <h2 id={`${id}-title`} className="tt-dialog-title">{heading ? <><em>{heading}</em> コンプリート</> : <><em>12 キー</em> コンプリート</>}</h2>
        <p id={`${id}-sub`} className="tt-dialog-sub">{title}</p>
        {subtitle ? <p className="tt-dialog-sub">{subtitle}</p> : null}
        <div className="tt-ring" data-count={items?.length ?? 12} aria-hidden="true">
          {(items ?? Array.from({ length: 12 }, (_, index) => ({ label: keys?.[index] ?? String(index + 1) }))).map((item, index, all) => {
            const double = all.length > 12;
            const pair = Math.floor(index / 2);
            const minor = double && index % 2 === 1;
            const angle = double ? ((pair + (minor ? 0.5 : 0)) / 12) * Math.PI * 2 - Math.PI / 2 : (index / all.length) * Math.PI * 2 - Math.PI / 2;
            const radius = double ? (minor ? 29 : 43) : 42;
            return <span key={index} data-minor={(item as { minor?: boolean }).minor || undefined} data-inner={minor || undefined} style={{ left: `${50 + Math.cos(angle) * radius}%`, top: `${50 + Math.sin(angle) * radius}%`, animationDelay: `${index * (double ? 50 : 70)}ms` }}>{item.label}</span>;
          })}
          <div className="tt-ring-mid"><b data-testid="warmup-complete-count">{count}</b><span>{unit}</span></div>
        </div>
        <div className="tt-dialog-actions">
          <Button variant="secondary" data-testid="warmup-again" onClick={onAgain}>もう 1 周する</Button>
          <Button ref={primaryRef} variant="primary" data-testid="warmup-back" onClick={onNext}>和声ラボへ戻る</Button>
        </div>
      </div>
    </Modal>
  );
}
