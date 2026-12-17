import { KeysStudioCover } from "../KeysStudioArt";
import { harmonyLabSnapshot, refreshHarmonyLabFile, useHarmonyLabFile } from "./harmonyLabFileStore";
/**
 * The R6 Harmony Lab map opens the first track; the overview exposes all four and all material remains unlocked.
 * Warmup summaries still launch the recommended key; their separate disclosure keeps all real per-key actions and progress.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { COF_FRESHNESS_MARK, COF_ORDER, cofKeyFreshness, recommendedCofKey } from "../../../domain/harmonyLab/circleOfFifths";
import {
  TEN_TRIAD_KEYS, recommendedTenTriadKey, tenTriadClearCount, tenTriadOrder,
} from "../../../domain/harmonyLab/tenTriads";
import {
  LOOP24_KEYS, loop24ClearCount, loop24ShortKeyName, recommendedLoop24Key,
} from "../../../domain/harmonyLab/loop24";
import { HARMONY_TRACK_IDS, getAllUnits, getDrillSpec, getDrillMeta, getUnitsByTrack } from "../../../domain/harmonyLab/curriculum/allUnits";
import { TRACK_LABELS, unitNumber } from "../../../domain/harmonyLab/curriculum/catalog";
import { drillRecordOf } from "../../../domain/harmonyLab/records";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { formatUnitRanges } from "../../../domain/harmonyLab/mapText";
import type { HarmonyDrillMeta, HarmonyKey, HarmonyUnitMeta } from "../../../domain/harmonyLab/types";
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

/** Three sleeve prints: a circle of twelve keys, stacked thirds and a four-note loop. */
function WarmupPrint({ tone }: Pick<WarmupCardProps, "tone">) {
  return <svg className="hl-print" viewBox="0 0 80 64" aria-hidden="true">
    <g className="hl-print-disc" transform="translate(46 32)">
      <circle r="29" fill="var(--lv-bg)" stroke="var(--lv-border-strong)" />
      {[25,21,17,13].map(r=><circle key={r} r={r} fill="none" stroke="currentColor" opacity=".3" />)}
      <circle r="9" fill="currentColor"/><circle r="2" fill="var(--lv-bg)"/>
    </g>
    <svg x="1" y="2" width="60" height="60" viewBox="0 0 60 60" overflow="hidden">
      <rect width="60" height="60" fill="currentColor"/>
      {tone==="cof" ? <g className="hl-print-wheel" fill="var(--print-ink)">
        <circle cx="30" cy="30" r="17" stroke="var(--print-ink)" fill="none" strokeWidth="1.5"/>
        {Array.from({length:12},(_,i)=><circle key={i} cx="30" cy="12" r={i%3?2.4:4} transform={`rotate(${i*30} 30 30)`} />)}
        <path d="M30 30V12A18 18 0 0 1 45.59 21Z" /><circle cx="30" cy="30" r="3"/>
      </g> : tone==="tt" ? <g fill="var(--print-ink)">
        {[0,1,2].map(i=><path key={i} className="hl-print-bar" opacity={1-i*.2} d={`M${6+i*16} 60V${31-i*10}a8 8 0 0 1 16 0V60Z`} />)}
        <circle cx="14" cy="13" r="4"/>
      </g> : <g fill="none" stroke="var(--print-ink)" strokeWidth="4" strokeLinecap="round">
        {[0,1,2].map(i=><path key={i} className="hl-print-loop" d={`M-5 ${27+i*9} Q9 ${45+i*9} 29 ${19+i*9} T65 ${16+i*9}`} />)}
        <circle cx="11" cy="14" r="5" fill="var(--print-ink)" stroke="none"/>
      </g>}
    </svg>
  </svg>;
}

function WarmupCard(props: WarmupCardProps) {
  return <section className="hl-map-cof hl-daily-card hl-warmup-card" data-tone={props.tone} data-testid={`${props.testId}-card`}>
    <button type="button" className="hl-card-hit" data-testid={props.testId} aria-label={props.ariaLabel} onClick={props.onOpen} />
    <div className="hl-warmup-inner">
      <WarmupPrint tone={props.tone} />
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
      <details className="hl-map-warmup-details">
        <summary data-testid={`${props.testId}-progress`} aria-label={`${props.title}の進み具合`}>進み具合</summary>
        <div className="hl-map-warmup-keys">{props.children}</div>
      </details>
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
  const { file, error } = useHarmonyLabFile();
  const [retryingRead, setRetryingRead] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [track, setTrack] = useState<"all" | (typeof HARMONY_TRACK_IDS)[number]>(HARMONY_TRACK_IDS[0]!);

  const records = file?.circleOfFifthsKeys ?? {};
  const recommended = useMemo(() => recommendedCofKey(records), [records]);
  const doneKeys = COF_ORDER.filter((key) => (records[String(key)]?.count ?? 0) > 0).length;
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
        <span className="hl-map-r6-warmup-total" aria-label={`5度圏 ${doneKeys} / 12、10トライアド ${tenDone} / 12、24調 ${loopDone} / 24`}>
          <span aria-hidden="true">準備練習 {doneKeys + tenDone + loopDone} / 48</span>
        </span>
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

      <aside className="hl-map-rail" aria-label="日課・進み具合">
        <WarmupCard
          tone="cof"
          role="01"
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
          role="02"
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
          role="03"
          minutes="1日3〜10分"
          clearCount={loopCleared}
          title="24調ループ"
          description="長調 → 平行短調 → 次の調へ。5度圏の順に、24 の調を止まらずにまわします。"
          todayLabel="今日の1キー"
          todayValue={LOOP24_KEYS[loopRecommended]!.name}
          testId="harmony-lab-map-loop24"
          ariaLabel={`24調ループを今日の1キー ${LOOP24_KEYS[loopRecommended]!.name}で始める`}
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
    </div>}

    <p className="hl-muted hl-map-foot">記録は和声ラボ専用。Deck には書き込みません。</p>
  </section>;
}
