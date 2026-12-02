/**
 * V410-01: the map's track line groups consecutive unit numbers, so Track 2 with Units 5–8 and 18–19 reads
 * 「Unit 5〜8・18〜19」, never the misleading 「Unit 5〜19」.
 */
export function formatUnitRanges(numbers: readonly number[]): string {
  const sorted = [...numbers].sort((left, right) => left - right);
  const ranges: string[] = [];
  for (const value of sorted) {
    const current = ranges[ranges.length - 1];
    if (!current) { ranges.push(String(value)); continue; }
    const [start, end] = current.split("〜").map(Number);
    if (value === (end ?? start!) + 1) ranges[ranges.length - 1] = start === value ? String(value) : `${start}〜${value}`;
    else ranges.push(String(value));
  }
  return ranges.length ? `Unit ${ranges.join("・")}` : "";
}
