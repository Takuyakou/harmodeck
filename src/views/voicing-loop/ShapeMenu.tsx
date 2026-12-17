/**
 * P25-08 L1: Voicing Loop's 「形 ▼」 — one button for 基本 and the four K shapes, their two parts and ②'s order
 * (the mock `Source.dc.html`). It replaces 「基本 ▼」 and 「詳しい設定」.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { parseExtendedTextChordLabel } from "../../domain/extendedTextProgression";
import {
  buildShapeVoicing, pickShapeForm, placementNotes,
  type GeneratedShapeOptions, type RootlessOrder, type VoicingShapeOptions,
} from "../../domain/voicingShapes";
import {
  TOPLINE_DESCRIPTION, TOPLINE_LABEL, type VoicingLoopShapeChoice, type VoicingLoopShapeOptions,
} from "../../domain/voicingShapes/loopShape";
import { optimizeToplineChords } from "../../domain/progressionVoicingPractice/topline";
import { addedTensionDegree, buildBasicWithParts } from "../../domain/voicingShapes/basicParts";
import { SEMI } from "../../domain/voicingShapes/recipe";
import { requestedShapeName, SHAPE_LABEL } from "../../domain/voicingShapes/names";
import { spellMidi } from "../../domain/chordDojo/targetSnapshot";
import { resolveProgressionPracticeVoicings } from "../../domain/progressionVoicingPractice/voicingResolution";
import { Presence } from "../../components/motion/Presence";
import { HoverTip } from "../../components/ui/HoverTip";
import { Switch } from "../../components/ui/controls";

const ITEMS: readonly (readonly [VoicingLoopShapeChoice, string, string])[] = [
  ["basic", "基本", "今までどおりの自動の音(形を決めない)"],
  ["shell", "シェル", "ルートと 3・5・7。全部の土台"],
  ["rootless", "ルートレス A/B", "左手 4 音。ルートはベースに任せる"],
  ["triad", "シェル+上の三和音", "左手 2 音、右手は三和音 1 つ"],
  ["quartal", "4 度積み", "右手を 4 度で積む。浮いた響き"],
  ["topline", TOPLINE_LABEL, TOPLINE_DESCRIPTION],
];
const ORDERS: readonly (readonly [RootlessOrder, string])[] = [["auto", "自動"], ["A", "A"], ["B", "B"]];
const EXAMPLE = parseExtendedTextChordLabel("Cmaj7")!;
const LOW = 36;
const HIGH = 84;
const pct = (note: number) => Math.round(((Math.min(HIGH, Math.max(LOW, note)) - LOW) / (HIGH - LOW)) * 1000) / 10;

/** TL-01: the menu's own name for a choice (the shared SHAPE_LABEL has no 「トップライン」). */
function choiceLabel(choice: VoicingLoopShapeChoice): string {
  return choice === "topline" ? TOPLINE_LABEL : SHAPE_LABEL[choice];
}

/**
 * V411-01 §4-2: the menu's right-hand preview dots. 基本 keeps a dashed track and quiet slate dots (no shape is
 * decided), トップライン holds the chord dots back in soft teal and marks only its highest note in 8px gold, and the
 * four forms stay crisp teal.
 */
function previewDotStyle(choice: VoicingLoopShapeChoice, dots: readonly number[], index: number, note: number): CSSProperties {
  const base: CSSProperties = { position: "absolute", left: `${pct(note)}%`, borderRadius: "50%" };
  if (choice === "basic") return { ...base, top: 2, width: 6, height: 6, marginLeft: -3, background: "var(--lv-text-muted)" };
  if (choice === "topline") {
    let topIndex = 0;
    dots.forEach((value, at) => { if (value > dots[topIndex]!) topIndex = at; });
    if (index === topIndex) {
      return {
        ...base, top: 1, width: 8, height: 8, marginLeft: -4, background: "#f2c66d",
        boxShadow: "0 0 0 2px rgba(242,198,109,.28), 0 0 8px rgba(242,198,109,.55)",
      };
    }
    return { ...base, top: 2, width: 6, height: 6, marginLeft: -3, background: "rgba(66,216,198,.45)" };
  }
  return { ...base, top: 2, width: 6, height: 6, marginLeft: -3, background: "var(--lv-accent)" };
}

function menuShapeName(options: VoicingLoopShapeOptions): string {
  if (options.shape !== "topline") return requestedShapeName(options as GeneratedShapeOptions);
  return [TOPLINE_LABEL, ...(options.tension ? ["テンション"] : []), ...(options.spread ? ["広げる"] : [])].join(" + ");
}

function exampleNotes(choice: VoicingLoopShapeChoice, options: VoicingLoopShapeOptions, basic: readonly number[]): number[] {
  if (choice === "topline") {
    const picked = optimizeToplineChords([EXAMPLE], { tension: options.tension, spread: options.spread })[0];
    return picked === undefined ? [] : [...picked.allNotes];
  }
  if (choice === "basic") {
    const sorted = [...basic].sort((a, b) => a - b);
    const built = buildBasicWithParts(EXAMPLE, { left: sorted.slice(0, 1), right: sorted.slice(1) }, { tension: options.tension, spread: options.spread });
    return [...built.left, ...built.right];
  }
  const built = buildShapeVoicing(EXAMPLE, { ...options, shape: choice } as VoicingShapeOptions);
  const form = pickShapeForm(built, options.rootlessOrder);
  return form === undefined ? [] : placementNotes(form.staticChoice);
}

let basicExample: readonly number[] | undefined;
/** Today's 基本 notes for the example chord (Cmaj7), drawn as the 基本 row's dots. */
function basicExampleNotes(): readonly number[] {
  if (basicExample !== undefined) return basicExample;
  const plan = resolveProgressionPracticeVoicings({
    version: 1, fingerprint: "shape-menu-example", source: { kind: "vault", reference: { ideaId: "example", blockId: "example" } },
    selection: "basic-full", bpm: 100, meter: { numerator: 4, denominator: 4 }, lengthBeats: 4,
    spans: [{ kind: "chord", eventIndex: 0, startBeat: 0, durationBeats: 4 }],
    events: [{ id: "example", startBeat: 0, durationBeats: 4, chord: { root: EXAMPLE.root, quality: EXAMPLE.quality, tensions: [...EXAMPLE.tensions], label: EXAMPLE.label } }],
  }, { lessonStudyCategory: "teacher", lessonProgressionOptimization: false });
  const first = plan.events[0];
  basicExample = first?.status === "SUPPORTED" ? first.voicing.midiNotes : [];
  return basicExample;
}

/** K11 / K5: 「+9(D)」 for the example chord. */
function addedName(): string | undefined {
  const degree = addedTensionDegree(EXAMPLE);
  if (degree === undefined) return undefined;
  const pitch = spellMidi(60 + ((EXAMPLE.root + (SEMI[degree] ?? 0)) % 12), { ...EXAMPLE, tensions: [degree as never] });
  return `+${degree.replace(/b/g, "♭").replace(/#/g, "♯")}(${pitch.step}${pitch.alter > 0 ? "♯".repeat(pitch.alter) : "♭".repeat(-pitch.alter)})`;
}

export function ShapeMenu({ value, enabled, onChange, smooth, onSmooth }: {
  readonly value: VoicingLoopShapeOptions;
  /** 自動生成 is chosen (otherwise the button is faded and cannot open). */
  readonly enabled: boolean;
  readonly onChange: (next: VoicingLoopShapeOptions) => void;
  /** P25-16 N7: 「なめらかにつなぐ」 lives at the bottom of this menu (L3: the same switch and the same memory). */
  readonly smooth: boolean;
  readonly onSmooth: (checked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  /** TL-01: the menu never runs past the window's bottom (six choices at 1280×720); it scrolls inside instead. */
  const [maxHeight, setMaxHeight] = useState<number>();
  const wrap = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const bottom = button.current?.getBoundingClientRect().bottom ?? 0;
      setMaxHeight(Math.max(160, Math.floor(window.innerHeight - bottom - 6 - 12)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);
  useEffect(() => { if (!enabled) setOpen(false); }, [enabled]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault(); event.stopPropagation();
      setOpen(false); button.current?.focus();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape, true); };
  }, [open]);

  const shape = value.shape;
  const basic = shape === "basic";
  const topline = shape === "topline";
  const tensionOk = basic || shape === "shell" || topline;
  const spreadOk = basic || shape === "shell" || shape === "rootless" || topline;
  const added = addedName();
  const items = useMemo(() => ITEMS.map(([id, label, desc]) => ({ id, label, desc, dots: exampleNotes(id, value, basicExampleNotes()) })), [value]);
  const parts = [value.tension && tensionOk ? "テンション" : "", value.spread && spreadOk ? "広げる" : ""].filter(Boolean);
  const choose = (next: Partial<VoicingLoopShapeOptions>) => onChange({ ...value, ...next });
  const tensionTip = !tensionOk ? `${choiceLabel(shape)} は、はじめからテンションが入っています`
    : added === undefined ? "コード名にもうテンションがあるので、足す音はありません"
    : `9・11・13 のうち、そのコードに合う音を 1 つ足す(例:Cmaj7 なら ${added.slice(1)})`;
  const spreadTip = spreadOk ? "左手をルート+5 度に広げ、右手を上に離す" : "基本・シェル・ルートレス・トップラインの時だけ使えます";

  return (
    <span ref={wrap} className={`relative inline-flex${enabled ? "" : " lv-tip-host"}`} data-testid="voicing-loop-shape">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} disabled={!enabled}
        aria-label={`形: ${menuShapeName(value)}`} className={enabled ? "lv-tip-host" : undefined}
        data-testid="voicing-loop-shape-button"
        onClick={() => { if (enabled) setOpen((current) => !current); }}
        style={{ height: 34, fontSize: 12, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", opacity: enabled ? 1 : 0.4,
          cursor: enabled ? "pointer" : "not-allowed" }}>
        <span style={{ fontSize: 11, color: "var(--lv-text-muted)" }}>{"形"}</span>
        <span style={{ fontWeight: 700 }} data-testid="voicing-loop-shape-label">{choiceLabel(shape)}</span>
        {parts.length > 0 ? <span style={{ color: "var(--lv-accent)" }}>{parts.map((part) => `+ ${part}`).join(" ")}</span> : null}
        <span aria-hidden="true" className="lv-motion-chevron" style={{ fontSize: 9, color: "var(--lv-text-secondary)" }}>{"▼"}</span>
        {enabled ? <HoverTip placement="top" start>自動生成で作る形</HoverTip> : null}
      </button>
      {/* V411-01 §4-1: a disabled button is no hover target, so its wrapper carries the chip. */}
      {enabled ? null : <HoverTip placement="top" start>自動生成を選択すると設定できます</HoverTip>}
      <Presence show={open} exitMs={120}>{(presence) => (
        <div role="group" aria-label="自動生成で作る形" data-testid="voicing-loop-shape-menu" className="lv-motion-pop lv-vl-shape-popup" data-presence={presence.state}
          onTransitionEnd={presence.onTransitionEnd} style={{ position: "absolute", left: 0, top: 40, zIndex: 30, width: 340, transformOrigin: "top left",
          ...(maxHeight === undefined ? {} : { maxHeight, overflowY: "auto" as const, overscrollBehavior: "contain" as const }),
          maxWidth: "calc(100vw - 24px)", padding: 6, whiteSpace: "normal" }}>
          <div className="lv-vl-shape-popup-head"><strong>自動生成で作る形</strong><button type="button" aria-label="形の選択を閉じる" onClick={() => { setOpen(false); button.current?.focus(); }}>×</button></div>
          <div className="lv-vl-shape-options">
          {items.map((item) => {
            const on = item.id === shape;
            return (
              <button key={item.id} type="button" aria-pressed={on} data-shape={item.id} className="lv-vl-shape-item"
                onClick={() => { choose({ shape: item.id }); setOpen(false); button.current?.focus(); }}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 10px", border: 0, borderRadius: 8,
                  background: on ? "var(--lv-accent-soft)" : "transparent", color: "var(--lv-text)", textAlign: "left" }}>
                <span aria-hidden="true" style={{ width: 12, color: "var(--lv-accent)", fontSize: 12 }}>{on ? "✓" : ""}</span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{item.label}</span>
                  <span style={{ fontSize: 11, color: "var(--lv-text-secondary)" }}>{item.desc}</span>
                </span>
                <span aria-hidden="true" className="lv-vl-shape-diagram" style={item.id === "basic"
                  ? { position: "relative", flex: "none", width: 74, height: 10, borderRadius: 5, border: "1px dashed var(--lv-border-strong)", background: "var(--lv-bg-subtle)" }
                  : { position: "relative", flex: "none", width: 74, height: 10, borderRadius: 5, background: "var(--lv-bg-subtle)" }}>
                  {item.dots.map((note, index) => <span key={`${note}-${index}`} style={previewDotStyle(item.id, item.dots, index, note)} />)}
                </span>
              </button>
            );
          })}
          </div>
          <div className="lv-vl-shape-parts" style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4, padding: "6px 4px 2px", borderTop: "1px solid var(--lv-border)" }}>
            <PartCheck label="テンションを足す" sub={!tensionOk ? "入り済み" : added ?? "なし"} tip={tensionTip}
              on={value.tension && tensionOk} disabled={!tensionOk || added === undefined} testId="voicing-loop-shape-tension"
              onChange={(checked) => choose({ tension: checked })} />
            <PartCheck label="広げる" sub="左 R・5" tip={spreadTip} on={value.spread && spreadOk} disabled={!spreadOk}
              testId="voicing-loop-shape-spread" onChange={(checked) => choose({ spread: checked })} />
          </div>
          {shape === "rootless" ? (
            <div role="group" aria-label="ルートレスの並び" style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 0 2px", padding: "8px 10px 4px",
              borderTop: "1px solid var(--lv-border)" }}>
              <span style={{ flex: 1, fontSize: 11, color: "var(--lv-text-secondary)" }}>{"ルートレスの並び"}</span>
              {ORDERS.map(([order, label]) => {
                const on = value.rootlessOrder === order;
                return <button key={order} type="button" aria-pressed={on} data-order={order} className="lv-vl-shape-order" onClick={() => choose({ rootlessOrder: order })}
                  style={{ height: 26, padding: "0 10px", border: `1px solid ${on ? "var(--lv-accent)" : "var(--lv-border-strong)"}`, borderRadius: 7,
                    background: on ? "var(--lv-accent-soft)" : "transparent", color: on ? "var(--lv-accent)" : "var(--lv-text-secondary)", fontSize: 12 }}>{label}</button>;
              })}
            </div>
          ) : null}
          {/* TL-01: トップライン always joins the whole loop by its top line, so the switch is shown ON and locked.
              The remembered value (`smooth`) is neither read nor written here; another shape shows it again. */}
          <div data-testid="voicing-loop-shape-smooth" data-locked={topline ? "true" : undefined}
            style={{ margin: "4px 0 2px", padding: "8px 10px 4px", borderTop: "1px solid var(--lv-border)" }}>
            <label className="lv-tip-host" style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 2px", cursor: topline ? "not-allowed" : "pointer", opacity: topline ? "var(--lv-shape-locked-label-opacity, 0.55)" : 1 }}>
              <Switch checked={topline ? true : smooth} label={"進行に合わせてなめらかにつなぐ"} disabled={topline}
                onChange={(checked) => { if (!topline) onSmooth(checked); }} />
              <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "var(--lv-text)" }}>{"なめらかにつなぐ"}
                  {topline ? <span data-testid="voicing-loop-shape-smooth-auto" style={{ marginLeft: 8, fontSize: 11, fontWeight: 400, color: "var(--lv-accent)" }}>{"自動適用"}</span> : null}
                </span>
                <span style={{ fontSize: 11, color: "var(--lv-text-secondary)" }}>{topline ? "トップラインは、はじめから上の音の流れを滑らかにつなぎます"
                  : "進行全体で、上の音と内側の音がなるべく動かない押さえ方を選びます"}</span>
              </span>
              {topline ? <HoverTip placement="top" start className="lv-tip-wrap">トップラインは、はじめから上の音の流れを滑らかにつなぎます</HoverTip> : null}
            </label>
          </div>
          <p style={{ margin: "4px 10px 4px", fontSize: 11, lineHeight: 1.6, color: "var(--lv-text-muted)" }}>
            {"この形で作れないコードは近い形で鳴らし、カードに「代わり」が付きます。"}
          </p>
          <button type="button" className="lv-vl-shape-close" onClick={() => { setOpen(false); button.current?.focus(); }}>閉じる</button>
        </div>
      )}</Presence>
    </span>
  );
}

function PartCheck({ label, sub, tip, on, disabled, testId, onChange }: {
  readonly label: string; readonly sub: string; readonly tip: string; readonly on: boolean; readonly disabled: boolean;
  readonly testId: string; readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 6px", borderRadius: 8, opacity: disabled ? 0.4 : 1,
      cursor: disabled ? "not-allowed" : "pointer" }}>
      <input type="checkbox" checked={on} disabled={disabled} data-testid={testId}
        onChange={(event) => onChange(event.currentTarget.checked)}
        style={{ width: 16, height: 16, accentColor: "var(--lv-accent)", margin: 0 }} />
      <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--lv-text)" }}>{label}<span style={{ marginLeft: 8, fontWeight: 400, color: on ? "var(--lv-accent)" : "var(--lv-text-muted)" }}>{sub}</span></span>
        <span style={{ fontSize: 11, color: "var(--lv-text-secondary)" }}>{tip}</span>
      </span>
    </label>
  );
}
