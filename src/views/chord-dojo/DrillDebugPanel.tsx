/** One MIDI event as the voicing drill judged it (the last 50 are kept on the screen, never saved). */
export interface DrillDebugEntry { at: number; channel: number; note: number; on: boolean; index: number; phase: string; passed: boolean }

/**
 * 判定の様子: the drill's table of MIDI events. V432-U1 (author's decision 2026-12-09): it is a developer aid, not for
 * the one who practises, so it shows only in fixture builds (`VITE_P527_E2E_FIXTURE=1`) and never in a product build.
 */
export function DrillDebugPanel({ entries }: { entries: readonly DrillDebugEntry[] }) {
  if (import.meta.env.VITE_P527_E2E_FIXTURE !== "1") return null;
  return <details className="dojo-drill-debug" data-testid="drill-debug">
    <summary>判定の様子</summary>
    <table className="dojo-drill-table">
      <thead><tr><th>時刻</th><th>ch</th><th>音</th><th>押/離</th><th>カード</th><th>結果</th></tr></thead>
      <tbody>{[...entries].reverse().map((entry, index) => <tr key={index} data-testid="drill-debug-row">
        <td>{entry.at.toFixed(0)}</td><td>{entry.channel + 1}</td><td>{entry.note}</td><td>{entry.on ? "押" : "離"}</td><td>{entry.index + 1}</td><td>{entry.passed ? "通過" : entry.phase}</td>
      </tr>)}</tbody>
    </table>
    <p>直近 50 件・この画面だけ。保存しません。</p>
  </details>;
}
