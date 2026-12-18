import { Check, ChevronRight, RotateCcw } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../components/ui";
import { DojoBackButton } from "../DojoBackButton";

type Kind = "tt" | "lp";

export function useWarmupLayout(ready: boolean, connected: boolean) {
  const [keyHeight, setKeyHeight] = useState(150);
  const stage = useRef<HTMLElement>(null);

  // Keep the two stages aligned even when the shell or a MIDI notice takes some of the height.
  useLayoutEffect(() => {
    if (!ready) return;
    const root = stage.current;
    const main = root?.closest("#main-content");
    if (!main || !root) return;
    const fit = () => {
      const low = window.innerHeight <= 760;
      const limit = low ? 132 : 210;
      const min = low ? 132 : 150;
      const top = root.querySelector("[data-key-bed]")?.getBoundingClientRect().top;
      if (top === undefined) return;
      const room = main.getBoundingClientRect().bottom - top - 24;
      setKeyHeight(Math.min(limit, Math.max(min, Math.floor(room))));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(main);
    window.addEventListener("resize", fit);
    for (const el of root.children) observer.observe(el);
    return () => {
      window.removeEventListener("resize", fit);
      observer.disconnect();
    };
  }, [ready, connected]);
  return { stage, keyHeight };
}

interface HeaderProps {
  kind: Kind;
  onBack: () => void;
  heading: ReactNode;
  restart: () => void;
  children: ReactNode;
}

export function WarmupHeader({ kind, onBack, heading, restart, children }: HeaderProps) {
  return <>
    <div className={kind + "-head wu-head"}>
      <DojoBackButton label="Chord Dojo" onBack={onBack} />
      {heading}
    </div>
    <div className={kind + "-row wu-row"}>
      {children}
      <Button size="sm" className="wu-reset" onClick={restart}><RotateCcw size={16} aria-hidden="true" />最初から</Button>
    </div>
  </>;
}

export function WarmupProgress({ kind, title, done, total, today, playing, children }: {
  kind: Kind; title: string; done: number; total: number; today: number; playing: boolean; children?: ReactNode;
}) {
  const count = kind === "tt" ? 10 : 8;
  return <div className="wu-progress">
    <h2>{title}</h2>
    {children}
    <span data-testid={kind + "-inputs"}>{kind === "tt" ? "入力" : "この調"} <b>{done}</b> / {total}</span>
    <div className="wu-meter" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => <i key={i}><span style={{ width: Math.max(0, Math.min(100, 100 * (done * count / total - i))) + "%" }} /></i>)}
    </div>
    {playing && <strong>試聴中</strong>}
    <span className="wu-today"><Check size={16} aria-hidden="true" />今日クリア <b data-testid={kind + "-today-count"}>{today}</b> / {kind === "tt" ? 12 : 24}</span>
  </div>;
}

export function WarmupPhrase({ notes, hand, left, right, active, chord, visible = true, fingering, triads }: {
  notes: readonly string[];
  hand: "left" | "right" | "both";
  left: readonly number[];
  right: readonly number[];
  active: number;
  chord?: boolean;
  visible?: boolean;
  fingering: boolean;
  triads?: boolean;
}) {
  const show = visible && fingering;
  const fingers = (i?: number) => show && <>
    {hand !== "left" && <span data-hand="right">{i === undefined ? "右手" : right[i]}</span>}
    {hand !== "right" && <span data-hand="left">{i === undefined ? "左手" : left[i]}</span>}
  </>;
  return <div className="wu-phrase" data-double={notes.length > 6 || undefined} aria-label="音と運指">
    {show && <div className="wu-labels">{fingers()}</div>}
    {notes.map((note, i) => <div key={i} className={triads ? "wu-note tt-note-chip" : "wu-note"}
      data-state={chord || i === active ? "now" : i < active ? "done" : "todo"}>
      <strong>{visible ? note : "·"}</strong>
      {fingers(i)}
    </div>)}
  </div>;
}

export function WarmupNext({ label, value }: { label: string; value: string }) {
  return <div className="wu-next"><span>{label}<ChevronRight size={16} aria-hidden="true" /></span><strong>{value}</strong></div>;
}
