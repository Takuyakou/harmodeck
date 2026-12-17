/** A second warm-up round is session-only: daily records stay intact while its own keys start unchecked. */
export function nextExtraRoundKey<T>(current: T, order: readonly T[], completed: ReadonlySet<T>): { key: T; due: boolean } {
  const idx = Math.max(0, order.indexOf(current));
  for (let offset = 1; offset < order.length; offset++) {
    const key = order[(idx + offset) % order.length]!;
    if (!completed.has(key)) return { key, due: true };
  }
  return { key: order[(idx + 1) % order.length] ?? current, due: false };
}
