/**
 * P27-01/P27-02/P27-03: the Harmony Lab map. All four tracks (19 units, 64 small tasks) are open from the first visit.
 * Each track is a four-column grid of unit cards — the unit number and its state, the title, the one-line summary, the
 * A/B comparison, and a divider carrying the key progress and the drill count — with the track's own progress beside its
 * name. P27-03-fix-2 F15 gives the map the mock's large-window layout: at 1680px and up the resume / 5度圏 warm-up /
 * progress column stands on the right; below that the same three become the band above the tracks, and under 1320px the
 * cards are two columns and the warm-up's 12 keys are six columns of two. The small tasks are switched inside the stage
 * (tabs), never as a row of buttons under the map card.
 */
import { useEffect, useMemo, useState } from "react";
import { COF_FRESHNESS_MARK, COF_ORDER, cofKeyFreshness, recommendedCofKey } from "../../../domain/harmonyLab/circleOfFifths";
import { HARMONY_TRACK_IDS, getAllUnits, getDrillMeta, getUnitsByTrack } from "../../../domain/harmonyLab/curriculum/allUnits";
import { TRACK_LABELS, unitNumber } from "../../../domain/harmonyLab/curriculum/catalog";
import { drillRecordOf, runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { formatUnitRanges } from "../../../domain/harmonyLab/mapText";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyLabFile, HarmonyUnitMeta } from "../../../domain/harmonyLab/types";
import { DojoBackButton } from "../DojoBackButton";
import {
  enterUnitFresh, harmonyResumeEntry, type HarmonyLabEntry,
} from "./harmonyLabSession";
import "./harmonyLab.css";

export interface HarmonyLabMapProps {
  readonly onBack: () => void;
  /** The unit card hands a fresh attempt back to the screen that owns the navigation. */
  readonly onOpenUnit: (entry: HarmonyLabEntry) => void;
  readonly onOpenCof: (key: HarmonyKey) => void;
}

interface UnitProgress {
  /** Keys with a completed Guided or Recall pass, summed over the unit's drills. */
  readonly done: number;
  /** Every recommended key of every drill of the unit. */
  readonly goal: number;
  /** Drills with at least one completed key. */
  readonly started: number;
}

const progressOf = (file: HarmonyLabFile | undefined, drills: readonly HarmonyDrillMeta[]): UnitProgress => {
  let done = 0;
  let goal = 0;
  let started = 0;
  for (const drill of drills) {
    goal += drill.defaultKeys.length;
    const record = file ? drillRecordOf(file, drill.unitId, drill.drillId) : undefined;
    const keys = new Set<number>([...(record?.guidedDoneKeys ?? []), ...(record?.recallDoneKeys ?? [])]);
    done += keys.size;
    if (keys.size > 0) started += 1;
  }
  return { done, goal, started };
};

const stateOf = (unit: HarmonyUnitMeta, progress: UnitProgress, resumed: boolean): { id: "mastered" | "active" | "open"; label: string } => {
  if (progress.started > 0 && progress.started >= unit.drills.length) return { id: "mastered", label: "習得済み" };
  if (progress.started > 0 || resumed) return { id: "active", label: "進行中" };
  return { id: "open", label: "開放中" };
};

const freshnessText = (freshness: "fresh" | "stale" | "none"): string =>
  freshness === "fresh" ? "7日以内" : freshness === "stale" ? "復習どき" : "未着手";

export function HarmonyLabMap(props: HarmonyLabMapProps) {
  const [file, setFile] = useState<HarmonyLabFile>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let alive = true;
    runtimeHarmonyLabRepository().load().then((loaded) => { if (alive) setFile(loaded); })
      .catch(() => { if (alive) setError("和声ラボの記録を読めませんでした。この記録はそのまま残しています。"); });
    return () => { alive = false; };
  }, []);

  const records = file?.circleOfFifthsKeys ?? {};
  const recommended = useMemo(() => recommendedCofKey(records), [records]);
  const doneKeys = COF_ORDER.filter((key) => (records[String(key)]?.count ?? 0) > 0).length;
  const resume = harmonyResumeEntry(file);
  const units = getAllUnits();
  const unitProgress = useMemo(
    () => new Map(units.map((unit) => [unit.unitId, progressOf(file, unit.drills)])),
    [file, units],
  );
  const recordCount = records[String(recommended)];
  const freshness = cofKeyFreshness(recordCount);
  const mastered = units.filter((unit) => stateOf(unit, unitProgress.get(unit.unitId)!, resume?.unitId === unit.unitId).id === "mastered").length;
  const drillCount = units.reduce((sum, unit) => sum + unit.drills.length, 0);
  const trackRows = HARMONY_TRACK_IDS.map((trackId) => {
    const trackUnits = getUnitsByTrack(trackId);
    const drillTotal = trackUnits.reduce((sum, unit) => sum + unit.drills.length, 0);
    const drillDone = trackUnits.reduce((sum, unit) => sum + unitProgress.get(unit.unitId)!.started, 0);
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
    const record = file?.units[resume.unitId]?.drills[resume.drillId];
    const keys = record?.recallDoneKeys.length ?? 0;
    const goal = drill?.defaultKeys.length ?? 3;
    return {
      title: drill?.title ?? resume.drillId,
      keyline: `${harmonyKeyName(resume.key)} ${drill?.tonality === "minor" ? "マイナー" : "メジャー"} · ${resume.mode === "recall" ? "記憶" : "ガイド"} · 記憶 ${keys} / ${goal}`,
    };
  })();

  const openDrill = (unit: HarmonyUnitMeta, drill: HarmonyDrillMeta) => {
    const same = resume?.unitId === unit.unitId && resume.drillId === drill.drillId;
    props.onOpenUnit(enterUnitFresh({
      unitId: unit.unitId,
      drillId: drill.drillId,
      key: same ? resume.key : drill.defaultKeys[0] ?? 0,
      mode: same ? resume.mode : "guided",
    }));
  };

  return <section className="dojo hl hl-map" data-testid="harmony-lab-map">
    <header className="hl-map-head">
      <DojoBackButton label="Chord Dojo" onBack={props.onBack} />
      <div className="hl-map-title">
        <span className="hl-kicker">和声ラボ · 全4トラック / {units.length}ユニット / {drillCount} 小課題</span>
        <h1>和声ラボ — 和声のしくみを、聴き比べて弾く</h1>
      </div>
      <div className="hl-map-pills" data-testid="harmony-lab-map-progress">
        <span className="hl-pill">習得 {mastered} / {units.length} ユニット</span>
        <span className="hl-pill">5度圏 {doneKeys} / 12 キー</span>
      </div>
    </header>
    {error ? <p className="hl-error" role="status">{error}</p> : null}

    <div className="hl-map-body">
      <section className="hl-map-tracks" aria-label="トラック">
        {trackRows.map(({ trackId, trackUnits, drillTotal, drillDone, range }) => <section className="hl-map-track" key={trackId} data-state="open" data-track={trackId}>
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
              const progress = unitProgress.get(unit.unitId)!;
              const state = stateOf(unit, progress, resume?.unitId === unit.unitId);
              const here = resume?.unitId === unit.unitId ? resume : undefined;
              const drill = (here && unit.drills.find((entry) => entry.drillId === here.drillId)) || unit.drills[0];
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
                  <span className="hl-unit-card-title" title={unit.title}>{unit.title}</span>
                  <span className="hl-unit-card-summary">{unit.summary}</span>
                  <span className="hl-unit-card-ab" title={`A/B: ${unit.abSummary}`}>
                    <span className="hl-unit-card-ab-tag">A/B</span>
                    <span className="hl-unit-card-ab-text">{unit.abSummary}</span>
                  </span>
                  <span className="hl-unit-card-foot">
                    <span className="hl-bar" aria-hidden="true"><i style={{ width: `${progress.goal ? Math.round(progress.done / progress.goal * 100) : 0}%` }} /></span>
                    <span className="hl-unit-card-keys">{progress.done} / {progress.goal} キー</span>
                    <span className="hl-unit-card-count">{unit.drills.length} 小課題</span>
                  </span>
                </button>
              </li>;
            })}
          </ul>
        </section>)}
      </section>

      <aside className="hl-map-rail" data-resume={resume ? "true" : "false"} aria-label="続きから・5度圏ウォームアップ・進み具合">
        {resume && resumeMeta ? <section className="hl-map-resume" data-testid="harmony-lab-map-resume">
          <span className="hl-kicker">前回のつづき</span>
          <p className="hl-map-resume-what" data-testid="harmony-lab-map-resume-what">Unit {unitNumber(resume.unitId)} · {resumeMeta.title}</p>
          <p className="hl-map-resume-meta" data-testid="harmony-lab-map-resume-meta">{resumeMeta.keyline}</p>
          <button type="button" className="hl-primary" data-testid="harmony-lab-map-resume-go" onClick={() => props.onOpenUnit(resume)}>続きから</button>
        </section> : null}

        <section className="hl-map-cof" aria-label="5度圏ウォームアップ" data-freshness={freshness}>
          <div className="hl-map-cof-desc">
            <span className="hl-kicker">日課 · 1日3〜8分</span>
            <h2>5度圏ウォームアップ</h2>
            <p className="hl-muted">音階8打鍵 → 7和音 → I – IV – V7 – I の19入力で、1キーを1周します。</p>
          </div>
          <div className="hl-map-cof-today">
            <span className="hl-caption">今日の1キー</span>
            <b data-testid="harmony-lab-map-today">{harmonyKeyName(recommended)} メジャー</b>
            <span className="hl-freshness" data-freshness={freshness}>
              {COF_FRESHNESS_MARK[freshness]} {freshnessText(freshness)}
            </span>
            <button type="button" className="hl-primary" data-testid="harmony-lab-map-cof" onClick={() => props.onOpenCof(recommended)}>
              今日の1キーを始める
            </button>
          </div>
          <ol className="hl-cof-strip" aria-label="12キーの鮮度と選択">
            {COF_ORDER.map((key) => {
              const keyFreshness = cofKeyFreshness(records[String(key)]);
              return <li key={key} data-freshness={keyFreshness} data-current={key === recommended || undefined} title={`${harmonyKeyName(key)} メジャー・${COF_FRESHNESS_MARK[keyFreshness]}`}>
                <button
                  type="button"
                  data-testid={`map-cof-key-${key}`}
                  aria-pressed={key === recommended}
                  aria-label={`${harmonyKeyName(key)} メジャー・${freshnessText(keyFreshness)}`}
                  onClick={() => props.onOpenCof(key)}
                >
                  <span>{harmonyKeyTonicName(key)}</span>
                  <b aria-hidden="true">{COF_FRESHNESS_MARK[keyFreshness]}</b>
                </button>
              </li>;
            })}
          </ol>
          <p className="hl-legend">
            <span data-freshness="fresh">◎ 7日以内</span>
            <span data-freshness="stale">↻ 8日以上（復習どき）</span>
            <span data-freshness="none">・ 未着手</span>
          </p>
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
      </aside>
    </div>

    <p className="hl-muted hl-map-foot">記録は和声ラボ専用のファイルに保存され、Vault には書き込みません。小課題は各ユニットの画面で切り替えます。</p>
  </section>;
}
