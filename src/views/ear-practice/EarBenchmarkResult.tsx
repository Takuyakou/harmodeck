import { KeysStudioCover } from "../chord-dojo/KeysStudioArt";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { playbackController } from "../../audio/playbackController";
import type { MidiPreviewNote } from "../../audio/chordPreview";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { SegmentedControl } from "../../components/ui/controls";
import { BENCHMARK_CONDITIONS, benchmarkQuestion, type EarLevel, type EarBenchmarkResult as Result } from "../../domain/earPractice";
import { answerListenNotes } from "./earPlayback";
import { displayChordLabel } from "./label";
import { EarChart } from "./EarChart";
import "./earBenchmarkReplay.css";
import { countText, dayLabel, diffCount, diffRate, diffSeconds, pct, secText, type Diff } from "./earFormat";

function DiffText({ diff }: { diff: Diff | undefined }) {
  return diff ? <span className="ear-diff" data-better={String(diff.better)}>{diff.text}</span> : <span className="ear-diff">—</span>;
}

/** Review the same fixed material through the usual preview channel, with no attempt or record. */
function BenchmarkReplay({ level }: { level: EarLevel }) {
  const { sound } = usePreviewSound();
  const id = useId();
  const prefix = `ear:benchmark-review:${id}:`;
  const playback = useSyncExternalStore(playbackController.subscribe, playbackController.getState);
  const active = playback.source?.kind === "practice" && playback.source.id.startsWith(prefix) ? playback.source.id : undefined;
  const questions = useMemo(() => Array.from({ length: BENCHMARK_CONDITIONS.questions }, (_, index) => ({
    value: index,
    question: benchmarkQuestion(level, index, BENCHMARK_CONDITIONS.bpm),
  })).filter((row) => row.question !== undefined), [level]);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const stop = useCallback(() => {
    request.current++;
    const owner = playbackController.getState().source;
    if (owner?.kind === "practice" && owner.id.startsWith(prefix)) playbackController.stop();
  }, [prefix]);
  useEffect(() => stop, [stop]);
  const question = questions.find((row) => row.value === index)?.question;
  if (!question) return null;
  const play = (key: string, notes: MidiPreviewNote[]) => {
    const replayId = prefix + key;
    setFailed(false);
    if (active === replayId) { stop(); return; }
    const localRequest = ++request.current;
    void playbackController.play({ kind: "practice", id: replayId }, { type: "notes", notes, bpm: question.bpm, sound })
      .catch(() => { if (request.current === localRequest) setFailed(true); });
  };
  const playAll = () => play("all", question.chords.flatMap((chord) => chord.notes.map((pitch) => ({
    pitch, startBeat: chord.startBeat, durationBeats: chord.durationBeats * 0.92, velocity: 90,
  }))));
  return <section className="ear-bench-review" aria-label="腕試しの聴き直し" data-testid="ear-benchmark-review" data-question-id={question.id}>
    <div className="ear-result-cards-head">
      <b>コードごとに聴き直す</b>
      <span>キー {question.keyName}</span>
      <button type="button" aria-pressed={active === prefix + "all"} data-testid="ear-benchmark-play-all" onClick={playAll}>通して聴く</button>
    </div>
    <SegmentedControl label="聴き直す問題" size="compact" value={String(index)}
      options={questions.map(({ value }) => ({ value: String(value), label: `第${value + 1}問` }))}
      onChange={(next) => { stop(); setFailed(false); setIndex(Number(next)); }} />
    <div className="ear-bench-chords">
      {question.chords.map((chord, order) => <button type="button" key={order}
        aria-label={`${order + 1}番目のコード ${displayChordLabel(chord.label)}`}
        aria-pressed={active === prefix + order} data-testid={`ear-benchmark-chord-${order}`}
        onClick={() => play(String(order), answerListenNotes(chord.notes, "chord", { chordBeats: question.beatsPerBar }).notes)}>
        <small>{order + 1}</small><b>{displayChordLabel(chord.label)}</b>
      </button>)}
    </div>
    {failed ? <p role="status">試聴を再生できませんでした。</p> : null}
  </section>;
}

/** The result of a 腕試し next to the one before it (the hints and the listens are written beside, so a difference in the conditions can be read). */
export function EarBenchmarkResult({ level, current, previous, history, onAgain, onRecords, onExit }: {
  level: EarLevel;
  current: Result | undefined;
  previous: Result | undefined;
  history: readonly Result[];
  onAgain: () => void;
  onRecords: () => void;
  onExit: () => void;
}) {
  const a = current?.figures;
  const b = previous?.figures;
  const rows: Array<{ id: string; label: string; now: string; before: string; diff: Diff | undefined }> = [
    { id: "first", label: "一発", now: pct(a?.firstTryRate), before: pct(b?.firstTryRate), diff: diffRate(a?.firstTryRate, b?.firstTryRate) },
    { id: "clean", label: "聴き直しなしで一発", now: pct(a?.cleanRate), before: pct(b?.cleanRate), diff: diffRate(a?.cleanRate, b?.cleanRate) },
    { id: "sec", label: "秒数(中央値)", now: secText(a?.medianSec), before: secText(b?.medianSec), diff: diffSeconds(a?.medianSec, b?.medianSec) },
    { id: "hints", label: "ヒントの数", now: current ? String(current.hints) : "—", before: previous ? String(previous.hints) : "—", diff: diffCount(current?.hints, previous?.hints) },
    { id: "replays", label: "聴き直しの合計", now: current ? String(current.replays) : "—", before: previous ? String(previous.replays) : "—", diff: diffCount(current?.replays, previous?.replays) },
  ];
  return (
    <div className="ear-run ear-result ear-bench-result" data-testid="ear-benchmark-result">
      <div className="ear-head">
        <button type="button" className="ear-back" data-testid="ear-benchmark-list" onClick={onExit}>一覧へ</button>
        <h1><KeysStudioCover family="ear" /> 腕試しの結果・レベル{level}</h1>
        <span className="ear-badge ear-badge-plain">4問・固定のキー・テンポ90</span>
      </div>
      {current ? <div className="ear-bench-history" data-testid="ear-benchmark-history">
        <article>
          <p><strong>{current.figures.firstTry} / {current.figures.measured}</strong> <span>一発</span></p>
          <EarChart bars testId="ear-benchmark-rate-trend" title="一発の割合" format={pct} max={1}
            points={history.map((run, index) => ({
              label: index === history.length - 1 ? "今回" : dayLabel(run.at),
              value: run.figures.firstTryRate,
            }))} />
        </article>
        <article>
          <p><strong>{secText(current.figures.medianSec)}</strong> <span>秒数の中央値</span></p>
          <EarChart bars testId="ear-benchmark-time-trend" title="同じレベルの推移" format={secText}
            max={Math.max(2, Math.ceil(Math.max(0, ...history.map((run) => run.figures.medianSec ?? 0)) / 2) * 2)}
            points={history.map((run, index) => ({
              label: index === history.length - 1 ? "今回" : dayLabel(run.at),
              value: run.figures.medianSec,
            }))} />
        </article>
      </div> : null}
      {current ? <BenchmarkReplay level={level} /> : null}
      {current ? <details className="ear-bench-detail" data-testid="ear-benchmark-details">
        <summary>前回との比較・詳しい内訳</summary>
        <table className="ear-table" data-testid="ear-benchmark-table">
          <thead><tr><th scope="col"><span className="sr-only">項目</span></th><th scope="col">今回</th><th scope="col">{previous ? `前回(${dayLabel(previous.at)})` : "前回"}</th><th scope="col">差</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-testid={`ear-benchmark-${row.id}`}>
                <th scope="row">{row.label}</th><td>{row.now}</td><td>{row.before}</td><td><DiffText diff={row.diff} /></td>
              </tr>
            ))}
            <tr><th scope="row">測ったコード</th><td>{current.figures.measured}</td><td>{previous ? previous.figures.measured : "—"}</td><td /></tr>
          </tbody>
        </table>
      </details> : <p className="ear-notice" role="alert" data-testid="ear-benchmark-missing">結果を出せませんでした(記録を保存できなかった可能性があります)。</p>}
      <p className="ear-help" data-testid="ear-benchmark-note">
        {previous ? "聴き直し・ヒントは使ってもかまいません。使った数を並べているので、条件の違いも読めます。" : "前回の腕試しはありません。今回の結果が、次からの比べる基準になります。"}
        {current && previous ? ` 平均の聴き直し: 今回 ${countText(current.figures.replayAvg)} / 前回 ${countText(previous.figures.replayAvg)}(1コードあたり)` : ""}
      </p>
      <div className="ear-actions">
        <button type="button" onClick={onAgain} data-testid="ear-benchmark-again">もう一度測る</button>
        <button type="button" onClick={onRecords} data-testid="ear-benchmark-records">耳の記録を見る</button>
        <button type="button" className="dojo-primary" onClick={onExit} data-testid="ear-benchmark-exit">選ぶ画面へ <kbd>Esc</kbd></button>
      </div>
    </div>
  );
}
