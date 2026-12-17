import { useMemo, useState, type ReactNode } from "react";
import { SegmentedControl } from "../../components/ui";
import { CURRICULUM, PRESETS, shapeKey, type Bass, type Preset } from "../../domain/chordDojo/recipes";
import type { Task } from "../../domain/chordDojo/store";
import { DojoKeyLegend } from "./DojoKeyGrid";
import "./dojoShapeCatalogR6.css";

interface ChoiceCard {
  readonly title: (task: Task) => string;
  readonly stateLabel: (task: Task) => string;
  readonly onPractice: (task: Task) => void;
}
const PRESET_OPTIONS = (Object.entries(PRESETS) as [Preset, string][]).map(([value, label]) => ({ value, label }));
const BASS_OPTIONS = [{ value: "self", label: "ベースは自分で" }, { value: "external", label: "別パート" }] as const;
const makeShape = (entry: typeof CURRICULUM[number]): Task => ({
  kind: "shape", key: shapeKey(entry.quality, entry.preset, entry.bass), review: false, ...entry, roots: [0, 5, 2], seconds: 60,
});

export function DojoShapeChooser({ title, stateLabel, onPractice, progress, preset, bass, onPreset, onBass }: ChoiceCard & {
  readonly progress: (task: Task) => ReactNode;
  readonly preset: Preset;
  readonly bass: Bass;
  readonly onPreset: (preset: Preset) => void;
  readonly onBass: (bass: Bass) => void;
}) {
  const [revised, setRevised] = useState(false);
  const rows = useMemo(() => CURRICULUM.filter(entry => entry.preset === preset && entry.bass === bass).map(makeShape), [preset, bass]);
  return <>
    <div className="dojo-r6-choose-controls dojo-shape-catalog-controls">
      <SegmentedControl label="形" value={preset} options={PRESET_OPTIONS} onChange={value => { setRevised(true); onPreset(value); }} />
      <SegmentedControl label="ベース" value={bass} options={BASS_OPTIONS} onChange={value => { setRevised(true); onBass(value); }} />
    </div>
    <div className="dojo-list dojo-r6-shapes dojo-r6-track-list" key={`${preset}/${bass}`} data-animate={revised ? "true" : undefined} data-testid="dojo-shape-results">
      {rows.map((task, index) => <article className="dojo-card" key={task.key}>
        <div className="dojo-shape-row-head">
          <span className="dojo-shape-track-no" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <h2>{title(task)}</h2><span className="dojo-badge">{stateLabel(task)}</span>
          <button type="button" data-focus-key={`practice:${task.key}`} onClick={() => onPractice(task)}>これを練習する</button>
        </div>
        {progress(task)}
      </article>)}
      {rows.length === 0 ? <p>この組み合わせの型はありません。</p> : null}
    </div>
    {rows.length > 0 ? <div className="dojo-shape-catalog-legend"><DojoKeyLegend showSelf /></div> : null}
  </>;
}
