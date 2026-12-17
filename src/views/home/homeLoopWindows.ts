import type { ChordTimelineItem } from "../../domain/types";

export interface HomeLoopWindow {
  readonly firstBar: number;
  readonly lastBar: number;
  readonly offset: number;
  readonly count: number;
}

/** Present at most four bars at a time without truncating the real timeline or renumbering events. */
export function homeLoopWindows(items: readonly ChordTimelineItem[], bars: number): HomeLoopWindow[] {
  const first = items[0]?.bar ?? 1;
  const lastOnset = items[items.length - 1]?.bar ?? first;
  const last = Math.max(lastOnset, first + Math.max(1, bars) - 1);
  const windows: HomeLoopWindow[] = [];
  let index = 0;
  for (let firstBar = first; firstBar <= last; firstBar += 4) {
    const lastBar = Math.min(last, firstBar + 3);
    const offset = index;
    while (index < items.length && items[index]!.bar <= lastBar) index += 1;
    windows.push({ firstBar, lastBar, offset, count: index - offset });
  }
  return windows;
}

export function homeLoopWindowIndex(
  windows: readonly HomeLoopWindow[],
  currentChord: number,
  manual: number,
): number {
  const active = currentChord < 0 ? -1 : windows.findIndex(window =>
    currentChord >= window.offset && currentChord < window.offset + window.count);
  return active < 0 ? Math.max(0, Math.min(manual, windows.length - 1)) : active;
}
