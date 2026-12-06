import { barRangeLabel, type CorrectionCard } from "./correctionModel";
import type { SaveRange } from "./saveCandidate";

/** The whole bars two cards span together, in either order. */
export function cardsBarRange(a: CorrectionCard, b: CorrectionCard, meter: number): SaveRange {
  const [first, last] = a.start <= b.start ? [a, b] : [b, a];
  return { startBar: Math.floor(first.start / meter + 1e-6) + 1, endBar: Math.floor((last.start + last.duration - 1e-6) / meter) + 1 };
}

/**
 * P10.2 §8: the card a click on bar `bar` selects — the one sounding on its first beat
 * (a card carried over from the bar before counts), else the first starting in the bar.
 */
export function cardForBar<T extends { start: number; duration: number }>(cards: readonly T[], bar: number, meter: number): T | undefined {
  const head = (bar - 1) * meter;
  return cards.find((card) => card.start <= head + 1e-6 && card.start + card.duration > head + 1e-6)
    ?? cards.find((card) => card.start > head && card.start < head + meter - 1e-6);
}

/**
 * V430-W5: the one line that says what will be saved. A chosen range also says the loop follows it, so the
 * range's words live here (the save form) and nowhere else on the screen.
 */
export function rangeCaption(range: SaveRange, chords: number): string {
  return `保存する範囲 ${barRangeLabel(range.startBar, range.endBar)}（${chords}コード）・ループもこの範囲`;
}
