import { useState } from "react";
import { ImportIcon } from "./icons";
import { Button } from "./ui";

const FLOW = ["MIDI をドロップ", "パートを確かめる", "選んで保存"] as const;

/** The one "nothing captured yet" guide shared by Home, Vault and the app's empty state. */
export function FirstCaptureGuide({ onMidi, onText, onSamples, className = "", appearance = "standard" }: {
  onMidi: () => void;
  onText?: () => void;
  /** P24-03: adds the three sample progressions; the button is drawn only when this is given. */
  onSamples?: () => void;
  className?: string;
  appearance?: "standard" | "first-record";
}) {
  // P24-03: one press adds all three; until the store has them the button stays pressed.
  const [samplesBusy, setSamplesBusy] = useState(false);
  const firstRecord = appearance === "first-record";
  return (
    <section className={`lv-first-capture ${className}`} data-appearance={appearance} data-testid="first-capture-guide" aria-labelledby="first-capture-title">
      {!firstRecord ? <div className="lv-first-capture-icon" aria-hidden="true"><ImportIcon size={22} /></div> : null}
      {firstRecord ? (
        <div className="lv-home-first-record-heading">
          <span className="lv-home-kicker">FIRST PRESS / 01</span>
          <p className="lv-home-first-record-display" aria-hidden="true">Your first<br />record.</p>
          <h1 id="first-capture-title" className="lv-first-capture-title">最初の進行を、棚に一枚。</h1>
        </div>
      ) : <h3 id="first-capture-title" className="lv-first-capture-title">最初の進行を取り込む</h3>}
      <p className="lv-first-capture-text">{firstRecord ? "MIDI かコード譜から始められます。" : "MIDI かコード譜のテキストから進行を取り込むと、ここに並びます。"}</p>
      <div className="lv-first-capture-actions">
        <Button variant={firstRecord ? "neutral" : "primary"} onClick={onMidi}>
          {firstRecord ? <ImportIcon size={15} aria-hidden="true" /> : null}MIDI から取り込む
        </Button>
        {onText ? <Button variant="neutral" onClick={onText}>コード譜のテキストを貼り付け</Button> : null}
        {onSamples && !firstRecord ? <Button variant="neutral" disabled={samplesBusy} data-testid="first-capture-samples"
          onClick={() => { setSamplesBusy(true); try { onSamples(); } finally { setSamplesBusy(false); } }}>サンプル進行を 3 件入れて試す</Button> : null}
      </div>
      {firstRecord && onSamples ? (
        <div className="lv-home-first-record-seed">
          <Button variant="ghost" disabled={samplesBusy} data-testid="first-capture-samples"
            onClick={() => { setSamplesBusy(true); try { onSamples(); } finally { setSamplesBusy(false); } }}>サンプル 3 曲を入れる</Button>
          <span>下の曲名から一曲ずつ試聴できます</span>
        </div>
      ) : null}
      {!firstRecord ? <ol className="lv-first-capture-flow" aria-label="取り込みの流れ">
        {FLOW.map((step, index) => (
          <li key={step}><span aria-hidden="true">{index + 1}</span>{step}</li>
        ))}
      </ol> : null}
    </section>
  );
}
