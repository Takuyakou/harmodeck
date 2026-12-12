import type { Loop24Hand } from "../../../domain/harmonyLab/loop24";

export function loop24FingerLabels(
  hand: Loop24Hand,
  notes: { left: readonly number[]; right: readonly number[] },
  left: readonly number[],
  right: readonly number[],
) {
  const labels = new Map<number, string>();
  for (const side of ["left", "right"] as const) {
    if (hand !== "both" && side !== hand) continue;
    const fingers = side === "left" ? left : right;
    const sequences = new Map<number, number[]>();
    notes[side].forEach((note, i) => {
      const sequence = sequences.get(note) ?? [];
      if (sequence[sequence.length - 1] !== fingers[i]) sequence.push(fingers[i]!);
      sequences.set(note, sequence);
    });
    sequences.forEach((sequence, note) => {
      const previous = labels.get(note);
      labels.set(note, (previous ? previous + "·" : "") + sequence.join("→"));
    });
  }
  return labels;
}
