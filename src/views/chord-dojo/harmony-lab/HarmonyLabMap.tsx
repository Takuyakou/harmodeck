import { KeysStudioCover } from "../KeysStudioArt";
import { harmonyLabSnapshot, refreshHarmonyLabFile, useHarmonyLabFile } from "./harmonyLabFileStore";
/**
 * The R6 Harmony Lab map opens the first track; the overview exposes all four and all material remains unlocked.
 */
import { useEffect, useRef, useState } from "react";
import { HARMONY_TRACK_IDS, getAllUnits, getDrillSpec, getDrillMeta, getUnitsByTrack } from "../../../domain/harmonyLab/curriculum/allUnits";
import { TRACK_LABELS, unitNumber } from "../../../domain/harmonyLab/curriculum/catalog";
import { drillRecordOf } from "../../../domain/harmonyLab/records";
import { harmonyKeyName } from "../../../domain/harmonyLab/spelling";
import { formatUnitRanges } from "../../../domain/harmonyLab/mapText";
import type { HarmonyDrillMeta, HarmonyUnitMeta } from "../../../domain/harmonyLab/types";
import {
  checkQueue, drillState, drillStateText, sameDayKeys, todayQueue, unitState, type HarmonyDrillState,
} from "../../../domain/harmonyLab/progress";
import { isBackgroundKeyBlocked } from "../../../components/ui/backgroundKeys";
import { HoverTip, ResumeBand, ResumeGoButton, SegmentedControl } from "../../../components/ui";
import { DojoBackButton } from "../DojoBackButton";
import {
  enterUnitFresh, harmonyModeLabel, harmonyResumeEntry, type HarmonyLabEntry,
} from "./harmonyLabSession";
import "./harmonyLab.css";
import "./harmonyLabMapR6.css";

export interface HarmonyLabMapProps {
  readonly onBack: () => void;
  /** The unit card hands a fresh attempt back to the screen that owns the navigation. */
  readonly onOpenUnit: (entry: HarmonyLabEntry) => void;
}

const STATE_LABEL: Record<HarmonyDrillState["id"], string> = {
  open: "未着手", active: "進行中", "delay-waiting": "後日確認待ち", "delay-ready": "後日確認できます", review: "復習中", mastered: "習得済み",
};
const OPEN_ORDER: readonly HarmonyDrillState["id"][] = ["review", "delay-ready", "active", "open", "delay-waiting", "mastered"];

export function HarmonyLabMap(props: HarmonyLabMapProps) {
  const { file, error } = useHarmonyLabFile();
  const [retryingRead, setRetryingRead] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [track, setTrack] = useState<"all" | (typeof HARMONY_TRACK_IDS)[number]>(HARMONY_TRACK_IDS[0]!);

  const resume = harmonyResumeEntry(file);
  useEffect(() => {
    if (!resume) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || isBackgroundKeyBlocked(event)) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      if (event.target instanceof Element && event.target.closest("input,select,textarea,button,a,summary,[contenteditable=true]")) return;
      event.preventDefault();
      props.onOpenUnit(resume);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [props.onOpenUnit, resume]);
  const units = getAllUnits();
  const now = Date.now();
  const stateOfDrill = (drill: HarmonyDrillMeta) => drillState(file ? drillRecordOf(file, drill.unitId, drill.drillId) : undefined, now, sameDayKeys(drill.unitId, drill.drillId));
  const masteredIn = (drills: readonly HarmonyDrillMeta[]) => drills.filter((drill) => stateOfDrill(drill).id === "mastered").length;
  const today = todayQueue(file, now);
  const checks = checkQueue(file, now);
  const allDrills = units.flatMap((unit) => unit.drills);
  const masteredDrills = masteredIn(allDrills);
  const staleDrills = allDrills.filter((drill) => { const state = stateOfDrill(drill); return state.id === "mastered" && state.stale; }).length;
  const mastered = units.filter((unit) => unitState(file, unit, now) === "mastered").length;
  const drillCount = units.reduce((sum, unit) => sum + unit.drills.length, 0);
  const trackRows = HARMONY_TRACK_IDS.map((trackId) => {
    const trackUnits = getUnitsByTrack(trackId);
    const drillTotal = trackUnits.reduce((sum, unit) => sum + unit.drills.length, 0);
    const drillDone = trackUnits.reduce((sum, unit) => sum + masteredIn(unit.drills), 0);
    const first = trackUnits[0];
    const last = trackUnits[trackUnits.length - 1];
    return {
      trackId,
      trackUnits,
      drillTotal,
      drillDone,
      range: first && last ? formatUnitRanges(trackUnits.map((unit) => unitNumber(unit.unitId))) : "",
    };
  });

  const resumeMeta = (() => {
    if (!resume) return undefined;
    const drill = getDrillMeta(resume.unitId, resume.drillId);
    return {
      title: drill?.title ?? resume.drillId,
      keyline: drill ? drillStateText(stateOfDrill(drill), now) : "",
    };
  })();

  const openDrill = (unit: HarmonyUnitMeta, drill: HarmonyDrillMeta) => {
    props.onOpenUnit(enterUnitFresh({ unitId: unit.unitId, drillId: drill.drillId, key: drill.defaultKeys[0] ?? 0, mode: "guided" }));
  };
  const startQueue = (kind: "today" | "check") => {
    const items = kind === "today" ? today : checks;
    const first = items[0];
    if (!first) return;
    props.onOpenUnit(enterUnitFresh({ ...first, mode: "recall", phase: kind === "today" ? "delay" : "check", queue: { kind, items, index: 0, results: [] } }));
  };

  return <section className="dojo hl hl-map hl-map-r6" data-testid="harmony-lab-map">
    <header className="hl-map-head">
      <DojoBackButton label="Chord Dojo" onBack={props.onBack} />
      <div className="hl-map-title">
        <KeysStudioCover family="lab" />
        <div>
          <h1 ref={headingRef} tabIndex={-1}>和声ラボ</h1>
          <p>全4トラック · {units.length}ユニット · {drillCount}小課題</p>
        </div>
      </div>
      {file && <div className="hl-map-pills" data-testid="harmony-lab-map-progress">
        <span className="hl-pill">習得 {mastered} / {units.length} <span className="hl-pill-unit">ユニット</span></span>
        <button type="button" className="hl-pill hl-pill-button lv-tip-host" data-testid="harmony-lab-map-check" disabled={masteredDrills === 0} onClick={() => startQueue("check")}>
          腕試し{staleDrills > 0 ? ` · 復習どき ${staleDrills}` : ""}
          <HoverTip placement="bottom" end>習得済みの小課題から 5 問。見本なし・1 回勝負です</HoverTip>
        </button>
        {today.length === 0 ? <button type="button" className="hl-pill" disabled>今日の確認 0</button> : null}
        {!resume ? <button type="button" className="hl-pill hl-map-start" data-testid="harmony-lab-map-start" onClick={()=>{
          const unit=track === "all" ? units[0] : trackRows.find(row=>row.trackId===track)?.trackUnits[0];
          if(unit?.drills[0])openDrill(unit,unit.drills[0]);
        }}>始める</button> : null}
      </div>}
    </header>
    {error ? <div className="hl-map-recovery" data-testid="harmony-lab-map-read-error">
      <div role="status" aria-atomic="true">
        <h2>練習記録を読めませんでした</h2>
        <p>元の練習記録はそのまま残しています。</p>
      </div>
      <button type="button" data-testid="harmony-lab-map-retry" disabled={retryingRead} onClick={() => {
        setRetryingRead(true);
        void refreshHarmonyLabFile().then(() => {
          if (!harmonyLabSnapshot().error) headingRef.current?.focus({ preventScroll: true });
        }).finally(() => setRetryingRead(false));
      }}>{retryingRead ? "読み込み中…" : "読み込みを再試行"}</button>
    </div> : null}
    {resume && resumeMeta && <ResumeBand
      screen="cd" testId="harmony-lab-map-resume" label="続きから"
      title={`Unit ${unitNumber(resume.unitId)} · ${resumeMeta.title}`}
      tags={[harmonyKeyName(resume.key, getDrillSpec(resume.unitId, resume.drillId, resume.key)?.tonality ?? "major"), harmonyModeLabel(resume.mode)]}
      when={resumeMeta.keyline || undefined}
    >
      <ResumeGoButton label="続ける" data-testid="harmony-lab-map-resume-go" onClick={() => props.onOpenUnit(resume)} />
    </ResumeBand>}
    {today.length > 0 ? <section className="hl-map-today" data-testid="harmony-lab-map-today-band" aria-label="今日の確認">
      <b>今日の確認</b>
      <span data-testid="harmony-lab-map-today-count">{today.length} 件</span>
      <span className="hl-muted">昨日までに当日合格した小課題を、別のキーで・見本なしで確かめます</span>
      <button type="button" className="hl-primary" data-testid="harmony-lab-map-today-start" onClick={() => startQueue("today")}>始める</button>
    </section> : null}

    {file && <div className="hl-map-body">
      <section className="hl-map-tracks" aria-label="トラック">
        <SegmentedControl label="トラックを表示" size="compact" value={track} onChange={setTrack}
          options={[{ value: "all", label: "全体" }, ...HARMONY_TRACK_IDS.map((id) => ({ value: id, label: TRACK_LABELS[id] }))]} />
        <div className="hl-map-track-list" key={track} data-overview={track === "all" || undefined}>
        {trackRows.filter(({ trackId }) => track === "all" || trackId === track).map(({ trackId, trackUnits, drillTotal, drillDone, range }) => <section className="hl-map-track" key={trackId} data-state="open" data-track={trackId}>
          <header className="hl-map-track-head">
            <span className="hl-track-tag">Track {trackId.slice(1)}</span>
            <h2 className="hl-track-name">{TRACK_LABELS[trackId]}</h2>
            <span className="hl-track-meta">{range} · {trackUnits.length} ユニット · {drillTotal} 小課題</span>
            <span className="hl-track-progress" data-testid={`harmony-lab-track-progress-${trackId}`}>
              <span className="hl-bar" aria-hidden="true"><i style={{ width: `${drillTotal ? Math.round(drillDone / drillTotal * 100) : 0}%` }} /></span>
              {drillDone} / {drillTotal} 小課題
            </span>
          </header>
          <ul className="hl-track-grid" data-testid={`harmony-lab-track-grid-${trackId}`}>
            {trackUnits.map((unit) => {
              const stateId = unitState(file, unit, now);
              const state = { id: stateId, label: STATE_LABEL[stateId] };
              const done = masteredIn(unit.drills);
              const drill = OPEN_ORDER.map((id) => unit.drills.find((entry) => stateOfDrill(entry).id === id)).find((entry) => entry !== undefined) ?? unit.drills[0];
              return <li key={unit.unitId}>
                <button
                  type="button"
                  className="hl-unit-card"
                  data-testid={`harmony-lab-unit-${unit.unitId}`}
                  data-status={state.id}
                  onClick={() => drill && openDrill(unit, drill)}
                >
                  <span className="hl-unit-card-head">
                    <span className="hl-unit-num">UNIT {unitNumber(unit.unitId)}</span>
                    <span className={`hl-unit-state hl-unit-state-${state.id}`}>{state.label}</span>
                  </span>
                  <span className="hl-unit-card-title" >{unit.title}</span>
                  {track !== "all" ? <>
                    <span className="hl-unit-card-summary">{unit.summary}</span>
                    <span className="hl-unit-card-ab">
                      <span className="hl-unit-card-ab-tag">A/B</span>
                      <span className="hl-unit-card-ab-text">{unit.abSummary}</span>
                    </span>
                  </> : null}
                  <span className="hl-unit-card-foot">
                    <span className="hl-bar" aria-hidden="true"><i style={{ width: `${unit.drills.length ? Math.round(done / unit.drills.length * 100) : 0}%` }} /></span>
                    <span className="hl-unit-card-keys">習得 {done} / {unit.drills.length}</span>
                    <span className="hl-unit-card-count">{unit.drills.length} 小課題</span>
                  </span>
                </button>
              </li>;
            })}
          </ul>
        </section>)}
        </div>
      </section>

        <section className="hl-map-progress" data-testid="harmony-lab-map-progress-list" aria-label="進み具合">
          <span className="hl-kicker">進み具合</span>
          <ul>
            {trackRows.map(({ trackId, drillTotal, drillDone }) => <li key={trackId}>
              <span>Track {trackId.slice(1)} · {TRACK_LABELS[trackId]}</span>
              <span className="hl-bar" aria-hidden="true"><i style={{ width: `${drillTotal ? Math.round(drillDone / drillTotal * 100) : 0}%` }} /></span>
              <em>{drillDone} / {drillTotal}</em>
            </li>)}
          </ul>
        </section>
    </div>}

    <p className="hl-muted hl-map-foot">記録は和声ラボ専用。Deck には書き込みません。</p>
  </section>;
}
