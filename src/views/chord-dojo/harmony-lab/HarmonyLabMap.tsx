/**
 * P27-01/P27-02/P27-03: the Harmony Lab map. All four tracks (19 units, 64 small tasks) are open from the first visit.
 * Each track is a four-column grid of unit cards — the unit number and its state, the title, the one-line summary, the
 * A/B comparison, and a divider carrying the key progress and the drill count — with the track's own progress beside its
 * name. P27-03-fix-2 F15 gives the map the mock's large-window layout: at 1680px and up the resume / 5度圏 warm-up /
 * progress column stands on the right; below that the same three become the band above the tracks, and under 1320px the
 * cards are two columns and the warm-up's 12 keys are six columns of two. The small tasks are switched inside the stage
 * (tabs), never as a row of buttons under the map card.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { COF_FRESHNESS_MARK, COF_ORDER, cofKeyFreshness, recommendedCofKey } from "../../../domain/harmonyLab/circleOfFifths";
import {
  TEN_TRIAD_KEYS, recommendedTenTriadKey, tenTriadClearCount, tenTriadOrder,
} from "../../../domain/harmonyLab/tenTriads";
import {
  LOOP24_KEYS, loop24ClearCount, loop24ShortKeyName, recommendedLoop24Key,
} from "../../../domain/harmonyLab/loop24";
import { HARMONY_TRACK_IDS, getAllUnits, getDrillMeta, getUnitsByTrack } from "../../../domain/harmonyLab/curriculum/allUnits";
import { TRACK_LABELS, unitNumber } from "../../../domain/harmonyLab/curriculum/catalog";
import { drillRecordOf, runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { formatUnitRanges } from "../../../domain/harmonyLab/mapText";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyLabFile, HarmonyUnitMeta } from "../../../domain/harmonyLab/types";
import {
  checkQueue, drillState, drillStateText, sameDayKeys, todayQueue, unitState, type HarmonyDrillState,
} from "../../../domain/harmonyLab/progress";
import { HoverTip } from "../../../components/ui";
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
  readonly onOpenTenTriads: (key: HarmonyKey) => void;
  readonly onOpenLoop24: (keyIndex: number) => void;
}

interface WarmupCardProps {
  readonly tone: "cof" | "tt" | "lp";
  readonly role: string;
  readonly minutes: string;
  readonly clearCount: number;
  readonly title: string;
  readonly description: string;
  readonly todayLabel: string;
  readonly todayValue: string;
  readonly testId: string;
  readonly ariaLabel: string;
  readonly onOpen: () => void;
  readonly children: ReactNode;
}

function WarmupCard(props: WarmupCardProps) {
  return <section className="hl-map-cof hl-daily-card hl-warmup-card" data-tone={props.tone} data-testid={`${props.testId}-card`}>
    <button type="button" className="hl-card-hit" data-testid={props.testId} aria-label={props.ariaLabel} onClick={props.onOpen} />
    <div className="hl-warmup-inner">
      <div className="hl-warmup-head">
        <div className="hl-warmup-kicker">
          <b>{props.role}</b>
          <span>{props.minutes}</span>
          <span className="hl-warmup-clear">クリア {props.clearCount} 回</span>
        </div>
        <div className="hl-warmup-today">
          <span>{props.todayLabel}</span>
          <b>{props.todayValue}</b>
        </div>
      </div>
      <h2>{props.title}</h2>
      <p>{props.description}</p>
      {props.children}
    </div>
  </section>;
}

const STATE_LABEL: Record<HarmonyDrillState["id"], string> = {
  open: "未着手", active: "進行中", "delay-waiting": "後日確認待ち", "delay-ready": "後日確認できます", review: "復習中", mastered: "習得済み",
};
const OPEN_ORDER: readonly HarmonyDrillState["id"][] = ["review", "delay-ready", "active", "open", "delay-waiting", "mastered"];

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
  const now = Date.now();
  const stateOfDrill = (drill: HarmonyDrillMeta) => drillState(file ? drillRecordOf(file, drill.unitId, drill.drillId) : undefined, now, sameDayKeys(drill.unitId, drill.drillId));
  const masteredIn = (drills: readonly HarmonyDrillMeta[]) => drills.filter((drill) => stateOfDrill(drill).id === "mastered").length;
  const today = todayQueue(file, now);
  const checks = checkQueue(file, now);
  const allDrills = units.flatMap((unit) => unit.drills);
  const masteredDrills = masteredIn(allDrills);
  const staleDrills = allDrills.filter((drill) => { const state = stateOfDrill(drill); return state.id === "mastered" && state.stale; }).length;
  const tenRecords = file?.tenTriadKeys ?? {};
  const tenRecommended = useMemo(() => recommendedTenTriadKey(tenRecords), [tenRecords]);
  const tenDone = TEN_TRIAD_KEYS.filter((key) => (tenRecords[String(key)]?.count ?? 0) > 0).length;
  const tenCleared = tenTriadClearCount(tenRecords);
  const cofCleared = COF_ORDER.reduce<number>((sum, key) => sum + (records[String(key)]?.count ?? 0), 0);
  const loopRecords = file?.loop24Keys ?? {};
  const loopRecommended = useMemo(() => recommendedLoop24Key(loopRecords, Date.now(), file?.loop24LastKeyId), [file?.loop24LastKeyId, loopRecords]);
  const loopCleared = loop24ClearCount(loopRecords);
  const loopDone = LOOP24_KEYS.filter((key) => (loopRecords[key.id]?.count ?? 0) > 0).length;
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

  return <section className="dojo hl hl-map" data-testid="harmony-lab-map">
    <header className="hl-map-head">
      <DojoBackButton label="Chord Dojo" onBack={props.onBack} />
      <div className="hl-map-title">
        <span className="hl-kicker">和声ラボ · 全4トラック / {units.length}ユニット / {drillCount} 小課題</span>
        <h1>和声ラボ — 和声のしくみを、聴き比べて弾く</h1>
      </div>
      <div className="hl-map-pills" data-testid="harmony-lab-map-progress">
        <span className="hl-pill">習得 {mastered} / {units.length} <span className="hl-pill-unit">ユニット</span></span>
        <span className="hl-pill"><i className="hl-pill-dot" data-tone="cof" />5度圏 {doneKeys} / 12 <span className="hl-pill-key">キー</span></span>
        <span className="hl-pill"><i className="hl-pill-dot" data-tone="tt" />10トライアド {tenDone} / 12 <span className="hl-pill-key">キー</span></span>
        <span className="hl-pill"><i className="hl-pill-dot" data-tone="lp" />24調 {loopDone} / 24</span>
        <button type="button" className="hl-pill hl-pill-button lv-tip-host" data-testid="harmony-lab-map-check" disabled={masteredDrills === 0} onClick={() => startQueue("check")}>
          腕試し{staleDrills > 0 ? ` · 復習どき ${staleDrills}` : ""}
          <HoverTip placement="bottom" end>習得済みの小課題から 5 問。見本なし・1 回勝負です</HoverTip>
        </button>
      </div>
    </header>
    {error ? <p className="hl-error" role="status">{error}</p> : null}
    {today.length > 0 ? <section className="hl-map-today" data-testid="harmony-lab-map-today-band" aria-label="今日の確認">
      <b>今日の確認</b>
      <span data-testid="harmony-lab-map-today-count">{today.length} 件</span>
      <span className="hl-muted">昨日までに当日合格した小課題を、別のキーで・見本なしで確かめます</span>
      <button type="button" className="hl-primary" data-testid="harmony-lab-map-today-start" onClick={() => startQueue("today")}>始める</button>
    </section> : null}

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
                  <span className="hl-unit-card-summary">{unit.summary}</span>
                  <span className="hl-unit-card-ab" >
                    <span className="hl-unit-card-ab-tag">A/B</span>
                    <span className="hl-unit-card-ab-text">{unit.abSummary}</span>
                  </span>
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
      </section>

      <aside className="hl-map-rail" data-resume={resume ? "true" : "false"} aria-label="続きから・日課・進み具合">
        {resume && resumeMeta ? <section className="hl-map-resume hl-daily-card" data-testid="harmony-lab-map-resume">
          <button type="button" className="hl-card-hit" data-testid="harmony-lab-map-resume-go" aria-label="前回のつづきを開く" onClick={() => props.onOpenUnit(resume)} />
          <span className="hl-kicker">前回のつづき</span>
          <p className="hl-map-resume-what" data-testid="harmony-lab-map-resume-what">Unit {unitNumber(resume.unitId)} · {resumeMeta.title}</p>
          <p className="hl-map-resume-meta" data-testid="harmony-lab-map-resume-meta">{resumeMeta.keyline}</p>
        </section> : null}

        <WarmupCard
          tone="cof"
          role="①並べる"
          minutes="1日3〜8分"
          clearCount={cofCleared}
          title="5度圏ウォームアップ"
          description="音階8打鍵 → 7和音 → I – IV – V7 – I の19入力で、1キーを1周します。"
          todayLabel="今日の1キー"
          todayValue={`${harmonyKeyName(recommended)} メジャー`}
          testId="harmony-lab-map-cof"
          ariaLabel={`5度圏ウォームアップを今日の1キー ${harmonyKeyName(recommended)} メジャーで始める`}
          onOpen={() => props.onOpenCof(recommended)}
        >
          <ol className="hl-cof-strip" aria-label="12キーの鮮度と選択">
            {COF_ORDER.map((key) => {
              const keyFreshness = cofKeyFreshness(records[String(key)]);
              return <li key={key} data-freshness={keyFreshness} data-current={key === recommended || undefined}>
                <button
                  type="button"
                  className="hl-strip-key"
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
        </WarmupCard>

        <WarmupCard
          tone="tt"
          role="②広げる"
          minutes="1日3〜8分"
          clearCount={tenCleared}
          title="10トライアドウォームアップ"
          description="オクターブの枠を押さえたまま、10 個のトライアドを往復で弾きます。"
          todayLabel="今日の1キー"
          todayValue={harmonyKeyName(tenRecommended)}
          testId="harmony-lab-map-ten-triads"
          ariaLabel={`10トライアドウォームアップを今日の1キー ${harmonyKeyName(tenRecommended)} で始める`}
          onOpen={() => props.onOpenTenTriads(tenRecommended)}
        >
          <ol className="hl-cof-strip" aria-label="10トライアドの12キー">
            {tenTriadOrder("chromatic").map((key) => {
              const keyFreshness = cofKeyFreshness(tenRecords[String(key)]);
              return <li key={key} data-freshness={keyFreshness} data-current={key === tenRecommended || undefined}>
                <button
                  type="button"
                  className="hl-strip-key"
                  data-testid={`map-tt-key-${key}`}
                  aria-pressed={key === tenRecommended}
                  aria-label={`${harmonyKeyName(key)}・${freshnessText(keyFreshness)}`}
                  onClick={() => props.onOpenTenTriads(key)}
                >
                  <span>{harmonyKeyName(key)}</span>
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
        </WarmupCard>

        <WarmupCard
          tone="lp"
          role="③閉じる"
          minutes="1日3〜10分"
          clearCount={loopCleared}
          title="24調ループ"
          description="長調 → 平行短調 → 次の調へ。5度圏の順に、24 の調を止まらずにまわします。"
          todayLabel="今日はここから"
          todayValue={LOOP24_KEYS[loopRecommended]!.name}
          testId="harmony-lab-map-loop24"
          ariaLabel={`24調ループを ${LOOP24_KEYS[loopRecommended]!.name} から始める`}
          onOpen={() => props.onOpenLoop24(loopRecommended)}
        >
          <ol className="hl-cof-strip hl-pair-strip" aria-label="12組の調">
            {Array.from({ length: 12 }, (_, pair) => {
              const major = LOOP24_KEYS[pair * 2]!;
              const minor = LOOP24_KEYS[pair * 2 + 1]!;
              const majorFreshness = cofKeyFreshness(loopRecords[major.id]);
              const minorFreshness = cofKeyFreshness(loopRecords[minor.id]);
              return <li key={pair} data-current={pair === Math.floor(loopRecommended / 2) || undefined}>
                <button
                  type="button"
                  className="hl-strip-key"
                  data-testid={`map-lp-pair-${pair}`}
                  aria-pressed={pair === Math.floor(loopRecommended / 2)}
                  aria-label={`${major.name}から始める`}
                  onClick={() => props.onOpenLoop24(pair * 2)}
                >
                  <span data-freshness={majorFreshness}>{loop24ShortKeyName(major)}<i aria-hidden="true">{COF_FRESHNESS_MARK[majorFreshness]}</i></span>
                  <span data-freshness={minorFreshness}>{loop24ShortKeyName(minor)}<i aria-hidden="true">{COF_FRESHNESS_MARK[minorFreshness]}</i></span>
                </button>
              </li>;
            })}
          </ol>
          <p className="hl-legend">
            <span data-freshness="fresh">◎ 7日以内</span>
            <span data-freshness="stale">↻ 8日以上（復習どき）</span>
            <span data-freshness="none">・ 未着手</span>
          </p>
        </WarmupCard>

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

    <p className="hl-muted hl-map-foot">記録は和声ラボ専用のファイルに保存され、Deck には書き込みません。小課題は各ユニットの画面で切り替えます。</p>
  </section>;
}
