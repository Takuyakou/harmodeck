/** V420-CD-3: the words and numbers of one lap's result screen (CD 05). */
import type { DrillLapResult } from "./judge";
import { SLOT_LABEL } from "./chart";
import { DRILL_RULES } from "./rules";
import type { DrillHand } from "./timeline";
import type { DrillKind, DrillPackV1, DrillStage, SlotsPerBeat } from "./types";

export interface BiasColumn {
  readonly hand: DrillHand;
  readonly slotInBar: number;
  /** 「1a」「2&」; with both hands 「右 1a」「左 1」. */
  readonly label: string;
  /** Math.round(meanDeviationMs); 0 when count is 0. */
  readonly meanMs: number;
  readonly count: number;
  readonly misses: number;
  /** count > 0 and |meanMs| > DRILL_RULES.justMs. */
  readonly out: boolean;
}

export interface ResultTile {
  readonly title: string;
  readonly value: string;
  readonly note: string;
  readonly bad: boolean;
}

/** +14 / −8 (U+2212) / 0, after Math.round. */
export function signedMs(ms: number): string {
  const value = Math.round(ms);
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return "0";
}

/** The names inside a beat, in the lane's order (the same as `DrillLane`'s SLOT_NAMES). */
function subName(slotsPerBeat: SlotsPerBeat, sub: number): string {
  if (slotsPerBeat === 4) return ["e", "&", "a"][sub - 1]!;
  if (slotsPerBeat === 3) return ["&", "a"][sub - 1]!;
  return "&";
}

/** 「1a」「2&」「3」 — the beat number, then the name inside the beat. */
export function slotLabel(slotInBar: number, slotsPerBeat: SlotsPerBeat): string {
  const beat = Math.floor(slotInBar / slotsPerBeat) + 1;
  const sub = slotInBar % slotsPerBeat;
  return sub === 0 ? String(beat) : `${beat}${subName(slotsPerBeat, sub)}`;
}

/** 「2 拍目」「2 拍目裏」「1 拍目の「a」」. */
export function slotPhrase(slotInBar: number, slotsPerBeat: SlotsPerBeat): string {
  const beat = Math.floor(slotInBar / slotsPerBeat) + 1;
  const sub = slotInBar % slotsPerBeat;
  if (sub === 0) return `${beat} 拍目`;
  // The 8th / 16th 「&」 is the off-beat; the 3連's 「&」 keeps its letter (the triplet has no off-beat).
  if ((slotsPerBeat === 4 && sub === 2) || (slotsPerBeat === 2 && sub === 1)) return `${beat} 拍目裏`;
  return `${beat} 拍目の「${subName(slotsPerBeat, sub)}」`;
}

const isLeft = (hand: DrillHand) => hand === "lh";

/** The columns with something in them: right (and the line) first, then the left; each by slot. */
export function biasColumns(result: DrillLapResult, slotsPerBeat: SlotsPerBeat): BiasColumn[] {
  const used = result.slots.filter((slot) => slot.count + slot.misses > 0);
  const both = used.some((slot) => !isLeft(slot.hand)) && used.some((slot) => isLeft(slot.hand));
  const ordered = [...used].sort((left, right) => {
    const hand = (isLeft(left.hand) ? 1 : 0) - (isLeft(right.hand) ? 1 : 0);
    return hand || left.slotInBar - right.slotInBar;
  });
  return ordered.map((slot) => {
    const meanMs = slot.count > 0 ? Math.round(slot.meanDeviationMs) : 0;
    return {
      hand: slot.hand,
      slotInBar: slot.slotInBar,
      label: `${both ? (isLeft(slot.hand) ? "左 " : "右 ") : ""}${slotLabel(slot.slotInBar, slotsPerBeat)}`,
      meanMs,
      count: slot.count,
      misses: slot.misses,
      out: slot.count > 0 && Math.abs(meanMs) > DRILL_RULES.justMs,
    };
  });
}

function handPhrase(column: BiasColumn, bothHands: boolean, slotsPerBeat: SlotsPerBeat): string {
  const prefix = bothHands ? (isLeft(column.hand) ? "左手の" : "右手の") : "";
  return `${prefix}${slotPhrase(column.slotInBar, slotsPerBeat)}`;
}

/** The one sentence under the bias chart. */
export function resultSentence(result: DrillLapResult, slotsPerBeat: SlotsPerBeat): string {
  const columns = biasColumns(result, slotsPerBeat);
  const bothHands = columns.some((column) => !isLeft(column.hand)) && columns.some((column) => isLeft(column.hand));
  const parts: string[] = [];

  const out = columns
    .filter((column) => column.out)
    .map((column, index) => ({ column, index }))
    .sort((left, right) => Math.abs(right.column.meanMs) - Math.abs(left.column.meanMs) || left.index - right.index)
    .slice(0, 2)
    .map((entry) => entry.column);
  if (out.length === 1) {
    const column = out[0]!;
    const phrase = handPhrase(column, bothHands, slotsPerBeat);
    parts.push(column.meanMs > 0 ? `${phrase}が遅れています。` : `${phrase}が早くなっています。`);
  } else if (out.length === 2) {
    const late = out.filter((column) => column.meanMs > 0);
    const early = out.filter((column) => column.meanMs < 0);
    const phraseOf = (column: BiasColumn) => handPhrase(column, bothHands, slotsPerBeat);
    if (!late.length || !early.length) {
      const [first, second] = out as [BiasColumn, BiasColumn];
      const tail = first.meanMs > 0 ? "が遅れています。" : "が早くなっています。";
      parts.push(`${phraseOf(first)}と ${phraseOf(second)}${tail}`);
    } else {
      parts.push(`${phraseOf(late[0]!)}が遅れ、${phraseOf(early[0]!)}が早くなっています。`);
    }
  }

  const mostMissed = columns
    .map((column, index) => ({ column, index }))
    .sort((left, right) => right.column.misses - left.column.misses || left.index - right.index)[0]?.column;
  if (mostMissed && mostMissed.misses >= 2) {
    parts.push(`${handPhrase(mostMissed, bothHands, slotsPerBeat)}は外しが ${mostMissed.misses} 回。`);
  }

  const failed = !result.passed;
  if (failed && result.weakestBar !== undefined) parts.push(`まず ${result.weakestBar + 1} 小節目だけを遅いテンポで。`);

  if (!parts.length) {
    return failed && result.pitchRatio < 0.9
      ? "打点は合っています。押さえ方をカードの音で確かめてください。"
      : "目立つ偏りはありません。";
  }
  return parts.join("");
}

const pct = (ratio: number) => Math.floor(ratio * 100);

/** The tiles under the band, with both timing and hand-gap measures when available. */
export function resultTiles(result: DrillLapResult, kind: DrillKind): ResultTile[] {
  const tiles: ResultTile[] = [
    { title: "打点", value: `${pct(result.timingRatio)}%`, note: `合った ${result.inWindow} / ${result.targets}`, bad: result.timingRatio < DRILL_RULES.timingPassRatio },
    { title: "音", value: `${pct(result.pitchRatio)}%`, note: kind === "comping" ? "コードが合った割合" : "音が合った割合", bad: result.pitchRatio < DRILL_RULES.pitchPassRatio },
    { title: "余計な音", value: `${result.extras}`, note: "型に無い所で打った数", bad: result.extras > DRILL_RULES.maxExtras },
  ];
  const mean = Math.round(result.meanDeviationMs);
  const meanNote = Math.abs(mean) <= 10 ? "ほぼぴったり"
    : mean > 35 ? "遅め"
      : mean > 10 ? "少し遅め"
        : mean < -35 ? "早め" : "少し早め";
  tiles.push({ title: "平均のずれ", value: `${signedMs(result.meanDeviationMs)}ms`, note: meanNote, bad: Math.abs(mean) > DRILL_RULES.justMs });
  tiles.push({ title: "ばらつき", value: `±${Math.round(result.sdMs)}ms`, note: "小さいほど安定", bad: result.sdMs > 40 });
  if (result.handGapMs !== undefined) {
    const gap = Math.round(result.handGapMs);
    const gapNote = Math.abs(gap) <= 10 ? "ほぼ同時" : gap > 10 ? "右手が左手より遅い" : "右手が左手より早い";
    tiles.push({ title: "左右の差", value: `右 ${signedMs(result.handGapMs)}ms`, note: gapNote, bad: Math.abs(gap) > DRILL_RULES.justMs });
    tiles.push({ title: "ぴったり", value: `${result.just} 回`, note: `±${DRILL_RULES.justMs} ms 以内`, bad: false });
  } else {
    tiles.push({ title: "ぴったり", value: `${result.just}`, note: `±${DRILL_RULES.justMs}ms 以内で打った数`, bad: false });
  }
  return tiles;
}

/** Why a lap failed: the timing, then the notes, then the extra strikes. */
export function failReason(summary: { readonly timingRatio: number; readonly pitchRatio: number; readonly extras: number }): string {
  if (summary.timingRatio < DRILL_RULES.timingPassRatio) return `打点が ${pct(summary.timingRatio)}%（85% 以上で合格）`;
  if (summary.pitchRatio < DRILL_RULES.pitchPassRatio) return `音が ${pct(summary.pitchRatio)}%（90% 以上で合格）`;
  return `余計な打鍵が ${summary.extras} 回（2 回まで）`;
}

export interface ResultCopyInput {
  readonly pack: DrillPackV1;
  readonly chartBars: number;
  readonly stage: DrillStage;
  readonly bpm: number;
  readonly free: boolean;
  readonly swappedTitle?: string;
  readonly result: DrillLapResult;
}

/** The text 「結果をコピー」 puts on the clipboard (the lead's format). */
export function resultCopyText(input: ResultCopyInput): string {
  const { pack, chartBars, stage, bpm, free, swappedTitle, result } = input;
  const kind = pack.kind === "comping" ? "バッキング" : "単音ライン";
  const plan = [
    `- ドリル: ${pack.title}（${kind} · ${pack.key} · ${pack.timeSignature} · ${SLOT_LABEL[pack.slotsPerBeat]} · ${chartBars} 小節）`,
    `- 段: ${stage} / 5 · ${bpm} BPM${free ? " · 自由練習" : ""}${swappedTitle ? ` · 進行を「${swappedTitle}」に差し替え` : ""}`,
    `- 結果: ${result.passed ? "合格" : `不合格（${failReason(result)}）`}`,
    `- 打点: ${pct(result.timingRatio)}%（±70ms 以内 ${result.inWindow} / ${result.targets}）`,
    `- 音: ${pct(result.pitchRatio)}%`,
    `- 余計な音: ${result.extras}`,
    `- 平均のずれ: ${signedMs(result.meanDeviationMs)}ms（+ は遅い）`,
    `- ばらつき: ±${Math.round(result.sdMs)}ms`,
  ];
  if (result.handGapMs !== undefined) plan.push(`- 左右の差: 右手が左手より ${signedMs(result.handGapMs)}ms`);
  const columns = biasColumns(result, pack.slotsPerBeat);
  const bias = columns.length
    ? columns.map((column) => `${column.label} ${signedMs(column.meanMs)}ms${column.misses > 0 ? `（外し ${column.misses}）` : ""}`).join("・")
    : "なし";
  plan.push(`- マスごとの偏り: ${bias}`);
  if (result.weakestBar !== undefined) plan.push(`- 一番崩れた小節: ${result.weakestBar + 1} 小節目`);
  return [
    "# 練習の結果（HarmoDeck の Custom Drill）",
    ...plan,
    "",
    "この結果を見て、崩れている所だけを集中して練習できる次のドリルを、さっきと同じ形式の JSON で 1 つ作ってください。",
  ].join("\n");
}
