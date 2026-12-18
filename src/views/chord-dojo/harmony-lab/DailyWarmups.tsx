import { HoverTip } from "../../../components/ui";
import { useEffect, useState, type ReactNode } from "react";
import type { HarmonyKey, HarmonyLabFile } from "../../../domain/harmonyLab/types";
import { harmonyKeyName, harmonyKeyTonicName } from "../../../domain/harmonyLab/spelling";
import { cofTodayClearKeys } from "./cofFlow";
import { COF_FRESHNESS_MARK, COF_ORDER, cofKeyFreshness, recommendedCofKey } from "../../../domain/harmonyLab/circleOfFifths";
import {
  localDateKey, tenTriadTodayClearKeys, recommendedTenTriadKey, tenTriadClearCount, tenTriadOrder,
} from "../../../domain/harmonyLab/tenTriads";
import {
  LOOP24_KEYS, loop24TodayClearKeys, loop24ClearCount, loop24ShortKeyName, recommendedLoop24Key,
} from "../../../domain/harmonyLab/loop24";

import "./dailyWarmups.css";

export interface WarmupActions {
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
  readonly cleared: number;
  readonly total: number;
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
  const done = props.cleared === props.total;
  return <section className="daily-item" data-tone={props.tone} data-complete={done || undefined} data-testid={`${props.testId}-card`}>
    <button type="button" className="daily-start lv-tip-host" data-testid={props.testId} data-focus-key={`home:${props.tone}`}
      aria-label={props.ariaLabel} aria-describedby={`${props.testId}-today`} onClick={props.onOpen}>
      <span className="daily-art">
        <WarmupPrint tone={props.tone} />
        {done && <svg className="daily-vinyl" viewBox="0 0 44 44" aria-hidden="true">
          <circle r="21" cx="22" cy="22" className="daily-rim"/>
          <circle cx="22" cy="22" r="17" opacity=".6"/>
          <circle cx="22" cy="22" r="14" opacity=".3"/>
          <path d="M14 22l5 5 11-11" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>}
      </span>
      <span className="daily-info" id={`${props.testId}-today`}>
        <b>{props.role}</b>
        <span>{done ? "今日クリア" : props.todayValue}</span>
      </span>
      <strong>{props.title}</strong>
      <HoverTip placement="top" className="lv-tip-wrap" start={props.tone === "cof"} end={props.tone === "lp"}>
        {`${props.minutes} · ${props.description}`}
      </HoverTip>
    </button>
    <details className="daily-details" onToggle={event => {
      if (event.currentTarget.open) event.currentTarget.scrollIntoView?.({ block: "nearest" });
    }}>
      <summary data-testid={`${props.testId}-progress`} aria-label={`${props.title}の進み具合`}>進み具合</summary>
      <div className="daily-count">
        <span>今日 {props.cleared} / {props.total}</span>
        <span>クリア {props.clearCount} 回</span>
      </div>
      {props.children}
    </details>
  </section>;
}

const freshnessText = (freshness: "fresh" | "stale" | "none"): string =>
  freshness === "fresh" ? "7日以内" : freshness === "stale" ? "復習どき" : "未着手";

export function DailyWarmups(props: WarmupActions & { readonly file: HarmonyLabFile }) {
  const { file } = props;
  const [today, setToday] = useState(() => localDateKey());
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const update = () => setToday(localDateKey());
    const timer = window.setTimeout(update, midnight.getTime() - now.getTime() + 50);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [today]);
  const records = file.circleOfFifthsKeys ?? {};
  const recommended = recommendedCofKey(records);
  const tenRecords = file.tenTriadKeys ?? {};
  const tenRecommended = recommendedTenTriadKey(tenRecords);
  const tenCleared = tenTriadClearCount(tenRecords);
  const cofCleared = COF_ORDER.reduce<number>((sum, key) => sum + (records[String(key)]?.count ?? 0), 0);
  const loopRecords = file.loop24Keys ?? {};
  const loopRecommended = recommendedLoop24Key(loopRecords, Date.now(), file.loop24LastKeyId);
  const loopCleared = loop24ClearCount(loopRecords);
  const circle = cofTodayClearKeys(records, today).size;
  const triads = tenTriadTodayClearKeys(tenRecords, today).size;
  const loop = loop24TodayClearKeys(loopRecords, today).size;
  const complete = circle === 12 && triads === 12 && loop === 24;
  return <section className="dojo-daily" aria-label="毎日のウォームアップ" data-testid="dojo-daily">

    <WarmupCard
      tone="cof"
      role="01"
      minutes="1日3〜8分"
      clearCount={cofCleared}
      title="5度圏ウォームアップ"
      description="音階8打鍵 → 7和音 → I – IV – V7 – I の19入力で、1キーを1周します。"
      cleared={circle} total={12}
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
      cleared={triads} total={12}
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
      cleared={loop} total={24}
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
    {complete && <div className="daily-finished" role="status">本日コンプリート</div>}
  </section>;
}
