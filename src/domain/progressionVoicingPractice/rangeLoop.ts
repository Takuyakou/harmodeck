/** Session-only range selection. Card ordinals are authoritative even without event ids. */
export interface VoicingLoopRange {
  readonly first: number;
  readonly last: number;
}

export interface VoicingLoopRangeSelection {
  readonly active?: VoicingLoopRange;
  readonly pendingStart?: number;
}

export const emptyVoicingLoopRangeSelection: VoicingLoopRangeSelection = Object.freeze({});

export function selectVoicingLoopRangeCard(
  selection: VoicingLoopRangeSelection,
  cardIndex: number,
  cardCount: number,
  immediate = false,
): VoicingLoopRangeSelection {
  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= cardCount) return selection;
  if (immediate) return Object.freeze({ active: Object.freeze({ first: cardIndex, last: cardIndex }) });
  if (selection.pendingStart === undefined) {
    if (selection.active && rangeContainsCard(selection.active, cardIndex)) {
      return emptyVoicingLoopRangeSelection;
    }
    return Object.freeze({ ...selection, pendingStart: cardIndex });
  }
  return Object.freeze({ active: Object.freeze({
    first: Math.min(selection.pendingStart, cardIndex),
    last: Math.max(selection.pendingStart, cardIndex),
  }) });
}

export function cancelVoicingLoopRangePending(selection: VoicingLoopRangeSelection): VoicingLoopRangeSelection {
  return selection.pendingStart === undefined ? selection : Object.freeze({ active: selection.active });
}

export function rangeContainsCard(range: VoicingLoopRange | undefined, cardIndex: number): boolean {
  return !range || cardIndex >= range.first && cardIndex <= range.last;
}

export function rangeBeatBounds(
  events: readonly { readonly startBeat: number; readonly durationBeats: number }[],
  range: VoicingLoopRange | undefined,
): { readonly startBeat: number; readonly endBeat: number } | undefined {
  if (!range || range.first < 0 || range.last < range.first || range.last >= events.length) return undefined;
  const first = events[range.first]!;
  const last = events[range.last]!;
  return Object.freeze({ startBeat: first.startBeat, endBeat: last.startBeat + last.durationBeats });
}

/**
 * v5.1: the cards a bar range covers — bars counted from 1 at the progression's start, `beatsPerBar` beats each.
 * Undefined when no card starts inside the bars.
 */
export function rangeOfBars(
  events: readonly { readonly startBeat: number }[],
  beatsPerBar: number,
  firstBar: number,
  lastBar: number,
): VoicingLoopRange | undefined {
  if (!(beatsPerBar > 0) || !Number.isInteger(firstBar) || !Number.isInteger(lastBar) || firstBar < 1 || lastBar < firstBar) return undefined;
  const from = (firstBar - 1) * beatsPerBar;
  const to = lastBar * beatsPerBar;
  const inside = events.flatMap((event, index) => event.startBeat >= from && event.startBeat < to ? [index] : []);
  return inside.length ? Object.freeze({ first: inside[0]!, last: inside[inside.length - 1]! }) : undefined;
}
