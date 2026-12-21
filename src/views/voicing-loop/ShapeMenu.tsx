import { ChevronDown, Layers, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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
import { SegmentedControl, Switch } from "../../components/ui/controls";

const ITEMS: readonly (readonly [VoicingLoopShapeChoice, string, string])[] = [
  ["basic", "基本", "コードに合わせて音を配置"],
  ["shell", "シェル", "ルートと響きの骨格を押さえる"],
  ["rootless", "ルートレス A/B", "ルートを省き、左手を中心に"],
  ["triad", "シェル+上の三和音", "左手は2音、右手は三和音"],
  ["quartal", "4 度積み", "右手を4度ずつ重ねる"],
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

export function ShapeMenu({ value, enabled, onChange, smooth, onSmooth, onOpen, onRestore, onPreview, chord }: {
  readonly value: VoicingLoopShapeOptions;
  /** Only applying a shape switches a fixed recording to generated notes. */
  readonly enabled: boolean;
  readonly onChange: (next: VoicingLoopShapeOptions) => void;
  readonly smooth: boolean;
  readonly onSmooth: (checked: boolean) => void;
  readonly onOpen: () => void;
  readonly onRestore?: () => void;
  readonly onPreview?: () => void;
  readonly chord: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    button.current?.focus();
  }
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault(); event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape, true); };
  }, [open]);

  useEffect(() => { if (!enabled) setOpen(false); }, [enabled]);
  const shape = value.shape;
  const basic = shape === "basic";
  const topline = shape === "topline";
  const tensionOk = basic || shape === "shell" || topline;
  const spreadOk = basic || shape === "shell" || shape === "rootless" || topline;
  const added = addedName();
  const items = useMemo(() => ITEMS.map(([id, label, desc]) => ({ id, label, desc, dots: exampleNotes(id, value, basicExampleNotes()) })), [value]);
  const choose = (next: Partial<VoicingLoopShapeOptions>) => onChange({ ...value, ...next });
  const tensionTip = !tensionOk ? `${choiceLabel(shape)} は、はじめからテンションが入っています`
    : added === undefined ? "コード名にもうテンションがあるので、足す音はありません"
    : `9・11・13 のうち、そのコードに合う音を 1 つ足す(例:Cmaj7 なら ${added.slice(1)})`;
  const spreadTip = spreadOk ? "左手をルート+5 度に広げ、右手を上に離す" : "基本・シェル・ルートレス・トップラインの時だけ使えます";


  return (
    <div ref={wrap} data-testid="voicing-loop-shape">
      <button ref={button} type="button" aria-expanded={open}
        aria-label={enabled ? `ボイシング: ${menuShapeName(value)}` : "ボイシング"}
        className="vl-shape-trigger lv-tip-host" data-testid="voicing-loop-shape-button"
        onClick={() => { if (!open) onOpen(); setOpen(!open); }}>
        <Layers size={16} aria-hidden="true" />
        <span>ボイシング</span>
        {enabled ? <b data-testid="voicing-loop-shape-label">{choiceLabel(shape)}</b> : null}
        <ChevronDown size={16} aria-hidden="true" />
        <HoverTip placement="bottom">{enabled ? menuShapeName(value) : "形を選ぶと自動生成に切り替わります"}</HoverTip>
      </button>
      <Presence show={open} exitMs={120}>{(presence) => (
        <div role="group" aria-label="ボイシング" data-testid="voicing-loop-shape-menu"
          className="lv-motion-pop vl-shape-sheet" data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd}>
          <div className="vl-row">
            <strong className="lv-tip-host" tabIndex={0}>ボイシング
              <HoverTip placement="bottom" start>この形で作れないコードは近い形で鳴らし、カードに「代わり」が付きます。</HoverTip>
            </strong>
            {!enabled ? <small>形を選ぶと自動生成に切り替わります</small> : null}
            <button type="button" disabled={!onPreview} onClick={onPreview}><Volume2 size={16} />{chord} を試聴</button>
            <button type="button" aria-label="形の選択を閉じる" onClick={close}><X size={16} /></button>
          </div>
          <div className="vl-recipes">
            {items.map((item) => {
              const on = enabled && item.id === shape;
              return (
                <button key={item.id} type="button" aria-pressed={on} data-shape={item.id} className="lv-vl-shape-item"
                  onClick={() => choose({ shape: item.id })}>
                  <span aria-hidden="true">{on ? "✓" : ""}</span>
                  <span><b>{item.label}</b><small>{item.id === "topline" ? "最高音の流れをなめらかに" : item.desc}</small></span>
                  <span aria-hidden="true" className="lv-vl-shape-diagram" style={item.id === "basic" ? { borderBottom: "1px dashed var(--lv-border)" } : undefined}>
                    {item.dots.map((note, index) => <span key={index} style={previewDotStyle(item.id, item.dots, index, note)} />)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="vl-parts">
            <PartCheck label="テンションを足す" tip={tensionTip}
              on={enabled && value.tension && tensionOk} disabled={!enabled || !tensionOk || added === undefined}
              testId="voicing-loop-shape-tension" onChange={(checked) => choose({ tension: checked })} />
            <PartCheck label="音域を広げる" tip={spreadTip} on={enabled && value.spread && spreadOk}
              disabled={!enabled || !spreadOk} testId="voicing-loop-shape-spread" onChange={(checked) => choose({ spread: checked })} />
            <div data-testid="voicing-loop-shape-smooth" data-locked={topline ? "true" : undefined}>
              <label className="lv-tip-host">なめらかにつなぐ
                <Switch checked={enabled && (topline || smooth)} label="進行に合わせてなめらかにつなぐ"
                  disabled={!enabled || topline} onChange={onSmooth} />
                {enabled && topline ? <span data-testid="voicing-loop-shape-smooth-auto">自動適用</span> : null}
                <HoverTip placement="top" className="lv-tip-wrap">{topline ? "トップラインは、はじめから上の音の流れを滑らかにつなぎます" : "進行全体で、上の音と内側の音がなるべく動かない押さえ方を選びます"}</HoverTip>
              </label>
            </div>
            {enabled && shape === "rootless" ? (
              <SegmentedControl label="ルートレスの並び" size="compact" value={value.rootlessOrder}
                options={ORDERS.map(([order, label]) => ({ value: order, label, data: { "data-order": order } }))}
                onChange={(rootlessOrder) => choose({ rootlessOrder })} />
            ) : null}
            {onRestore ? <button type="button" className="vl-restore" onClick={() => { onRestore(); close(); }}>元MIDIに戻す</button> : null}
          </div>
        </div>
      )}</Presence>
    </div>
  );
}

function PartCheck({ label, tip, on, disabled, testId, onChange }: {
  readonly label: string; readonly tip: string; readonly on: boolean; readonly disabled: boolean;
  readonly testId: string; readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label className="lv-tip-host">
      {label}
      <input type="checkbox" checked={on} disabled={disabled} data-testid={testId}
        onChange={(event) => onChange(event.currentTarget.checked)} />
      <HoverTip placement="top" className="lv-tip-wrap">{tip}</HoverTip>
    </label>
  );
}
