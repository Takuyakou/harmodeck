const LABEL_GAP = 35;
const EDGE_INSET = 18;

/** Larger callouts occupy the existing score bounds without moving any notation. Input rows are top to bottom. */
export function spreadCompactStaffFingers(rows: readonly number[], top: number, bottom: number): readonly number[] | undefined {
  if (rows.length === 0) return [];
  const first = top + EDGE_INSET;
  const last = bottom - EDGE_INSET;
  if ((rows.length - 1) * LABEL_GAP > last - first) return undefined;

  const spaced: number[] = [];
  rows.forEach((row, i) => spaced.push(i === 0 ? row : Math.max(row, spaced[i - 1]! + LABEL_GAP)));
  // Centre on the original positions, then reserve enough room for every remaining label.
  const centre = rows.reduce((sum, row, i) => sum + row - spaced[i]!, 0) / rows.length;
  let previous = first - LABEL_GAP;
  return spaced.map((y, i) => {
    previous = Math.max(previous + LABEL_GAP, Math.min(y + centre, last - (rows.length - 1 - i) * LABEL_GAP));
    return previous;
  });
}
