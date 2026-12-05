/** V420-CD: the words of Custom Drill's cards and list (the mock's words, driven by the data). */
import { parseDrillKey } from "../../domain/customDrill/notes";
import { practiceTempo } from "../../domain/customDrill/rules";
import { shiftedDrillKey } from "../../domain/customDrill/sequenceStage";
import { otherKeyShift } from "../../domain/customDrill/timeline";
import { SLOT_LABEL } from "../../domain/customDrill/chart";
import type { DrillListState } from "../../domain/customDrill/progress";
import type { DrillKind, DrillPackV1, DrillShape, DrillStage } from "../../domain/customDrill/types";

export const DRILL_STATE_LABEL: Readonly<Record<DrillListState, string>> = {
  open: "未着手",
  active: "進行中",
  tomorrow: "翌日に確かめる",
  clear: "クリア",
};

export function stateLabel(state: DrillListState): string {
  return DRILL_STATE_LABEL[state];
}

export function kindLabel(kind: DrillKind): string {
  return kind === "comping" ? "バッキング" : "単音ライン";
}

const SHAPE_LABEL: Readonly<Record<DrillShape, string>> = {
  shell: "シェル",
  rootless: "ルートレス",
  triad: "トライアド",
  quartal: "4度",
};

/** 押さえ方: the shape, `＋テンション` after it; a pack without `voicing` is a shell (the engine's default). */
export function shapeLabel(pack: DrillPackV1): string {
  if (pack.kind !== "comping") return "";
  const shape = pack.voicing?.shape ?? "shell";
  return SHAPE_LABEL[shape] + (pack.voicing?.tension ? "＋テンション" : "");
}

const DAY_MS = 86_400_000;

function dayNumber(iso: string): number | undefined {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? Math.floor(time / DAY_MS) : undefined;
}

/** 「最後に弾いた日 今日／昨日／n日前」; never played: 「まだ弾いていません」. */
export function lastPlayedText(lastPlayedAt: string | undefined, now: Date): string {
  if (!lastPlayedAt) return "まだ弾いていません";
  const then = dayNumber(lastPlayedAt);
  const today = dayNumber(now.toISOString());
  if (then === undefined || today === undefined) return "まだ弾いていません";
  const days = Math.max(0, today - then);
  if (days === 0) return "最後に弾いた日 今日";
  if (days === 1) return "最後に弾いた日 昨日";
  return `最後に弾いた日 ${days}日前`;
}

/** `C · 82 BPM · 16分` and, with swing, ` · スウィング 14%`. */
export function cardMeta(pack: DrillPackV1): string {
  const swing = pack.swing && pack.swing > 0 ? ` · スウィング ${Math.round(pack.swing * 100)}%` : "";
  return `${pack.key} · ${pack.bpm} BPM · ${SLOT_LABEL[pack.slotsPerBeat]}${swing}`;
}

/** 「+20ms · 12/3」, 「−12ms · 12/3」 or 「未設定」 (the pill under タイミング合わせ). */
export function calibrationText(calibration: { readonly offsetMs: number; readonly at: string } | undefined): string {
  if (!calibration) return "未設定";
  const sign = calibration.offsetMs >= 0 ? "+" : "−";
  const at = new Date(calibration.at);
  const date = `${at.getMonth() + 1}/${at.getDate()}`;
  return `${sign}${Math.abs(calibration.offsetMs)}ms · ${date}`;
}

/** V420-REL 1-2a: the five stage names, per kind (the number is never in the name). */
export const STAGE_NAMES = {
  comping: ["聴く", "型だけ弾く", "ゆっくり弾く", "目標テンポで弾く", "クリックなしで弾く"],
  sequence: ["聴く", "自分のペースで弾く", "ゆっくり弾く", "目標テンポで弾く", "別のキーで弾く"],
} as const;

export const CIRCLED = ["①", "②", "③", "④", "⑤"] as const;

/** 「③ ゆっくり弾く」 */
export function stageTitle(kind: DrillKind, stage: DrillStage): string {
  return `${CIRCLED[stage - 1]} ${STAGE_NAMES[kind][stage - 1]}`;
}

/** The short line under the stage row and in the lap band: tempo and what the stage shows. */
export function stageHint(pack: DrillPackV1, stage: DrillStage): string {
  const practice = practiceTempo(pack.bpm);
  if (pack.kind === "sequence") {
    if (stage === 1) return `${pack.bpm} BPM・お手本`;
    if (stage === 2) return "自分のペース・鍵盤の見本あり";
    if (stage === 3) return `${practice} BPM・鍵盤の見本あり`;
    if (stage === 4) return `${pack.bpm} BPM・鍵盤の見本なし`;
    const key = parseDrillKey(shiftedDrillKey(pack.key, otherKeyShift(pack)))?.label ?? pack.key;
    return `${pack.bpm} BPM・${key}・音名なし`;
  }
  if (stage === 1) return `${pack.bpm} BPM・お手本`;
  if (stage === 2) return `${practice} BPM・最初のコードだけ`;
  if (stage === 3) return `${practice} BPM・鍵盤の見本あり`;
  if (stage === 4) return `${pack.bpm} BPM・鍵盤の見本なし`;
  return `${pack.bpm} BPM・2 小節ごとにクリックが消える`;
}
