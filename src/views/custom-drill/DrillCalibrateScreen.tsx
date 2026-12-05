/** V420-CD: the timing calibration (CD 09 · CD 10): 16 clicks, tap along, keep the middle. */
import { useEffect, useRef, useState } from "react";
import type { PreviewSound } from "../../audio/chordPreview";
import { ToneDrillAudio } from "../../features/custom-drill/application/drillAudio";
import { subscribeDrillNotes } from "../../features/custom-drill/application/drillInput";
import { DrillRunner } from "../../features/custom-drill/application/drillRunner";
import { calibrationTimeline, computeCalibration, type CalibrationResult } from "../../domain/customDrill/calibration";
import { DRILL_RULES } from "../../domain/customDrill/rules";
import { publishDrillProbe } from "./drillProbe";

export interface DrillCalibrateScreenProps {
  readonly connected: boolean;
  readonly sound: PreviewSound;
  readonly returnLabel: string;
  readonly onBack: () => void;
  readonly onSave: (result: { readonly offsetMs: number; readonly sdMs: number; readonly kept: number }) => void;
}

const CLICKS = calibrationTimeline().clicks.map((click) => click.atMs);
const HALF = 60_000 / DRILL_RULES.calibrationBpm / 2;

export function DrillCalibrateScreen({ connected, sound, returnLabel, onBack, onSave }: DrillCalibrateScreenProps) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CalibrationResult>();
  const [dots, setDots] = useState<readonly string[]>([]);
  const [past, setPast] = useState(0);
  const runnerRef = useRef<DrillRunner>();
  const audioRef = useRef<ToneDrillAudio>();
  const frameRef = useRef<number>();

  const stop = () => {
    runnerRef.current?.stop();
    runnerRef.current = undefined;
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
    frameRef.current = undefined;
    setRunning(false);
  };

  useEffect(() => () => { stop(); audioRef.current?.dispose(); }, []);

  const start = async () => {
    stop();
    setResult(undefined);
    const timeline = calibrationTimeline();
    const audio = new ToneDrillAudio();
    audioRef.current = audio;
    const runner = new DrillRunner({
      audio,
      subscribe: (onNote) => subscribeDrillNotes(onNote),
      run: { timeline, countInBeats: DRILL_RULES.calibrationCountIn, laps: 1, sounds: new Set(), clickInBar: () => true, sound },
      onLap: (_lap, _result, notes) => {
        const next = computeCalibration(CLICKS, notes.map((note) => note.atMs));
        setResult(next);
        if (next.ok) onSave({ offsetMs: next.offsetMs, sdMs: next.sdMs, kept: next.kept });
        setRunning(false);
        if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
        frameRef.current = undefined;
      },
    });
    runnerRef.current = runner;
    setRunning(true);
    try {
      await runner.start();
      const firstLapEpochMs = runner.lapStartEpochMs(0);
      if (firstLapEpochMs !== undefined) publishDrillProbe({
        kind: "calibration", firstLapEpochMs, lapMs: timeline.lapMs, offsetMs: 0,
        targets: timeline.clicks.map((click) => ({ atMs: click.atMs, pitches: [60] })),
      });
    } catch {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const runner = runnerRef.current;
      const position = runner?.position();
      if (runner && position && position.elapsedMs >= 0) {
        const elapsed = position.elapsedMs;
        const notes = runner.lapNotes(0);
        setDots(CLICKS.map((click, index) => {
          if (index < DRILL_RULES.calibrationDiscard) return "skip";
          if (notes.some((note) => Math.abs(note.atMs - click) <= HALF)) return "hit";
          if (Math.abs(elapsed - click) <= HALF) return "now";
          return "wait";
        }));
        setPast(CLICKS.filter((click) => elapsed > click + HALF).length);
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => { if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current); };
  }, [running]);

  const state = (index: number) => dots[index] ?? (index < DRILL_RULES.calibrationDiscard ? "skip" : "wait");
  const describe = () => {
    if (!result || !result.ok) return "";
    if (result.offsetMs < 0) return `鍵盤の音が、クリックより ${Math.abs(result.offsetMs)}ms 早く届いています。判定の時に、この分を戻します。`;
    if (result.offsetMs > 0) return `鍵盤の音が、クリックより ${result.offsetMs}ms 遅く届いています。判定の時に、この分を戻します。`;
    return "ずれはありません。";
  };

  const restart = () => { setResult(undefined); void start(); };

  return <section className="dojo hl cd" data-testid="cd-calibrate">
    <header className="hl-map-head">
      <button type="button" className="cd-back" onClick={onBack}>‹ Custom Drill</button>
      <div className="hl-map-title">
        <span className="hl-kicker">Custom Drill · タイミング合わせ</span>
        <h1>クリックに合わせて、好きな鍵を叩く</h1>
      </div>
    </header>
    <div className="cd-calib">
      <section className="cd-step">
        <h2><b>1</b>やり方</h2>
        <p className="cd-calib-why">判定が早い・遅いとずれて感じる時に、クリックに合わせて鍵を叩いて、その遅れを測ります。測った後は、この分を差し引いて判定します。測るまでは、遅れを 0 として判定します。</p>
        <ul className="cd-calib-list">
          <li>BPM 90 のクリックが 4 回鳴ってから、16 回鳴ります。16 回に合わせて叩いてください。</li>
          <li>最初の 4 回は数えません（慣れるため）。残り 12 回のずれの真ん中を使います。</li>
          <li>ふだん練習する時のスピーカーかヘッドホンで。出力を変えたら、やり直してください。Bluetooth は遅れが揺れるので使わないでください。</li>
        </ul>
      </section>
      <section className="cd-step cd-calib-run">
        <h2><b>2</b>叩く<small>{running ? `${past} / 16` : result ? result.ok ? "16 / 16 ✓" : "16 / 16" : ""}</small></h2>
        <div className="cd-calib-dots" aria-hidden="true">{Array.from({ length: DRILL_RULES.calibrationTaps }, (_, index) => <i key={index} data-state={state(index)} data-bar={index % 4 === 0 || undefined} />)}</div>
        {result ? (result.ok ? <div className="cd-calib-result cd-calib-done" data-testid="cd-calib-done">
          <div className="cd-calib-done-head"><span className="cd-calib-done-mark" aria-hidden="true">✓</span><b>タイミング合わせができました</b></div>
          <p>{describe()}<br />次の練習から、この値で判定します。</p>
          <dl>
            <dt>ずれ</dt><dd><b>{result.offsetMs}</b> ms</dd>
            <dt>ばらつき</dt><dd><b>{Math.round(result.sdMs)}</b> ms</dd>
            <dt>数えた回数</dt><dd><b>{result.kept}</b> / {DRILL_RULES.calibrationTaps - DRILL_RULES.calibrationDiscard}</dd>
          </dl>
          <div className="cd-row cd-row-end">
            <button type="button" className="hl-quiet" onClick={restart}>もう一度測る</button>
            <button type="button" className="cd-new" data-testid="cd-calibrate-done" onClick={onBack}>{returnLabel}</button>
          </div>
        </div> : <div className="cd-calib-result cd-calib-fail" data-testid="cd-calib-fail">
          <b>測れませんでした</b>
          <p>
            {result.reason === "too-spread" ? `ばらつきが ${Math.round(result.sdMs ?? 0)}ms あります。40ms 以下で使えます。もう一度叩いてください。`
              : `叩いた回数が足りません（${result.kept ?? 0} / ${DRILL_RULES.calibrationTaps - DRILL_RULES.calibrationDiscard}）。もう一度叩いてください。`}
          </p>
          <div className="cd-row cd-row-end">
            <button type="button" className="cd-new" onClick={restart}>もう一度叩く</button>
          </div>
        </div>) : running ? <div className="cd-row">
          <button type="button" className="cd-stop" onClick={stop}><span aria-hidden="true">■</span> 止める</button>
          <span className="hl-muted">叩いた所が緑になります。外した所は空いたまま進みます。</span>
        </div> : <div className="cd-row">
          <button type="button" className="cd-new" data-testid="cd-calibrate-start" disabled={!connected} onClick={() => void start()}>始める</button>
          {connected ? null : <span className="hl-muted">MIDI 鍵盤をつないでください</span>}
        </div>}
      </section>
    </div>
  </section>;
}
