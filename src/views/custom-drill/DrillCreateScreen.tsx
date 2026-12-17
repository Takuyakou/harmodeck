/** V420-CD: write a pack with an LLM, paste it back, hear it once, save (CD 02 · CD 03). */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PreviewSound } from "../../audio/chordPreview";
import type { NotificationTone } from "../../components/notifications";
import { DrillRunner } from "../../features/custom-drill/application/drillRunner";
import { subscribeDrillNotes } from "../../features/custom-drill/application/drillInput";
import { ToneDrillAudio } from "../../features/custom-drill/application/drillAudio";
import { SLOT_LABEL, beatsPerBarOf } from "../../domain/customDrill/chart";
import { keyPrefersFlats, parseDrillKey } from "../../domain/customDrill/notes";
import { buildCreatePrompt, buildRepairRequest } from "../../domain/customDrill/prompt";
import type { CustomDrillRepository } from "../../domain/customDrill/records";
import { buildDrillTimeline } from "../../domain/customDrill/timeline";
import { readPastedPack, readProgressionVoicings } from "../../domain/customDrill/validate";
import { textIntakeSeedOf, type TextIntakeSeed } from "../../domain/customDrill/intake";
import type { DrillKind } from "../../domain/customDrill/types";
import { ChartCards, DrillLane } from "./DrillLane";
import { SegmentedControl } from "../../components/ui/controls";
import { SequenceLane } from "./SequenceLane";
import { VaultProgressionMenu } from "./VaultProgressionMenu";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import { shapeLabel } from "./drillLabels";

export interface DrillCreateScreenProps {
  readonly repository: CustomDrillRepository;
  readonly sound: PreviewSound;
  readonly setToast: (message?: string, tone?: NotificationTone) => void;
  readonly onBack: () => void;
  readonly onSaved: (id: string) => void;
  /** CD-3: the Vault progressions the prompt can borrow a chart from. */
  readonly vaultProgressions?: readonly DrillVaultProgression[];
  /** CD-5: a chord progression opens in the text intake (the App brings the screen up). */
  readonly onOpenTextIntake?: (seed: TextIntakeSeed) => void;
}

/** V420-UI-1: the length asked for in the prompt — 「ランダム」 picks one of the four each time. */
type BarsChoice = "random" | 4 | 8 | 12 | 16;
const BARS_CHOICES: readonly BarsChoice[] = ["random", 4, 8, 12, 16];
const RANDOM_BARS = [4, 8, 12, 16] as const;

export function DrillCreateScreen({ repository, sound, setToast, onBack, onSaved, vaultProgressions = [], onOpenTextIntake }: DrillCreateScreenProps) {
  const [kind, setKind] = useState<DrillKind | "progression">("comping");
  const [theme, setTheme] = useState("");
  const [bars, setBars] = useState<BarsChoice>("random");
  // The length the copied prompt asked for; the reply is checked against it.
  const [askedBars, setAskedBars] = useState<number>();
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState("");
  const [listened, setListened] = useState(false);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const vaultOrigin = useRef<HTMLButtonElement>(null);
  const vaultMenuId = useId();
  const [vaultChosen, setVaultChosen] = useState<DrillVaultProgression>();
  const runnerRef = useRef<DrillRunner>();
  const audioRef = useRef<ToneDrillAudio>();

  const read = useMemo(() => pasted.trim() ? readPastedPack(pasted, kind) : undefined, [pasted, kind]);
  const parsed = read?.ok && read.kind === kind ? read : undefined;
  const errors = read && read.ok === false ? read.errors : undefined;
  const readJsonText = read && read.ok === false ? read.jsonText : undefined;
  const pack = parsed && parsed.kind !== "progression" ? parsed.pack : undefined;
  const progression = parsed?.kind === "progression" ? parsed.progression : undefined;
  const drillRead = parsed && parsed.kind !== "progression" ? parsed : undefined;
  const chart = parsed?.chart;
  const lines = pasted ? pasted.split("\n").length : 0;

  useEffect(() => () => { runnerRef.current?.stop(); audioRef.current?.dispose(); }, []);

  const copy = async (text: string, done: () => void, doneText: string) => {
    try {
      await navigator.clipboard.writeText(text);
      done();
      setToast(doneText, "success");
    } catch {
      setToast("コピーできませんでした", "error");
    }
  };

  /** V420-UI-1: copy the prompt with the length; 「ランダム」 draws a new one on every press. */
  const copyPrompt = () => {
    if (vaultChosen) {
      // CD-3: the Vault's chart comes with its own length and key.
      setAskedBars(vaultChosen.bars);
      void copy(
        buildCreatePrompt(kind, theme, {
          title: vaultChosen.title,
          ...(vaultChosen.key === undefined ? {} : { key: vaultChosen.key }),
          timeSignature: vaultChosen.timeSignature,
          chart: vaultChosen.chart,
        }),
        () => setCopied(true),
        "プロンプトをコピーしました",
      );
      return;
    }
    const asked = bars === "random" ? RANDOM_BARS[Math.floor(Math.random() * RANDOM_BARS.length)]! : bars;
    setAskedBars(asked);
    void copy(buildCreatePrompt(kind, theme, undefined, { bars: asked }), () => setCopied(true), "プロンプトをコピーしました");
  };

  const stopListening = () => {
    const runner = runnerRef.current;
    runnerRef.current = undefined;
    runner?.stop();
    setListening(false);
  };

  const listen = async () => {
    if (!pack || !chart) return;
    if (listening) { stopListening(); return; }
    const timeline = buildDrillTimeline(pack, chart, { bpm: pack.bpm });
    const audio = new ToneDrillAudio();
    audioRef.current = audio;
    const runner = new DrillRunner({
      audio,
      subscribe: (onNote) => subscribeDrillNotes(onNote),
      run: { timeline, countInBeats: 0, laps: 1, sounds: new Set(["rh", "lh", "line", "pad"]), clickInBar: () => true, sound },
      onDone: () => {
        if (runnerRef.current !== runner) return;
        runnerRef.current = undefined;
        setListening(false);
        setListened(true);
      },
    });
    runnerRef.current = runner;
    setListening(true);
    try {
      await runner.start();
    } catch {
      if (runnerRef.current !== runner) return; // A stopped or superseded preview cannot change the new draft.
      stopListening();
      setToast("お手本を鳴らせませんでした", "error");
    }
  };

  const save = async () => {
    if (!pack || !listened || saving) return;
    setSaving(true);
    try {
      const { id, file: added } = await repository.addPack(pack);
      await repository.recordListened(id);
      onSaved(id);
      void added;
    } catch (error) {
      setToast(error instanceof Error ? error.message : "保存できませんでした", "error");
    } finally {
      setSaving(false);
    }
  };

  return <section className="dojo hl cd cd-create-screen" data-testid="cd-create">
    <header className="hl-map-head">
      <button type="button" className="cd-back" onClick={onBack}>‹ Custom Drill</button>
      <span className="cd-sleeve" data-kind={kind} aria-hidden="true"><i /></span>
      <div className="hl-map-title">
        <span className="hl-kicker">Custom Drill · 新しく作る</span>
        <h1>AI に練習を書かせて、取り込む</h1>
      </div>
    </header>
    <div className="cd-create">
      <div className="cd-create-left">
        <section className="cd-step">
          <h2><b>1</b>何を練習したいか</h2>
          <div data-testid="cd-kind">
            <SegmentedControl
              label="種類"
              value={kind}
              onChange={(value) => { stopListening(); setListened(false); setKind(value); setCopied(false); setAskedBars(undefined); }}
              options={[
                { value: "comping", label: "バッキング", testId: "cd-kind-comping" },
                { value: "sequence", label: "単音ライン", testId: "cd-kind-sequence" },
                { value: "progression", label: "コード進行", testId: "cd-kind-progression" },
              ]}
            />
          </div>
          <p className="cd-create-destination">{kind === "progression"
            ? "保存先：Deck。テキスト取り込みで聴いてから保存。"
            : kind === "sequence"
              ? "保存先：Custom Drill。片手の単音ライン。"
              : "保存先：Custom Drill。左右のバッキング。"}</p>
          <div className="cd-bars">
            <span className="hl-muted">長さ</span>
            <div data-testid="cd-bars">
              <SegmentedControl
                label="長さ"
                value={String(bars)}
                onChange={(value) => setBars(value === "random" ? "random" : Number(value) as BarsChoice)}
                options={BARS_CHOICES.map((value) => ({
                  value: String(value),
                  label: value === "random" ? "ランダム" : String(value),
                  disabled: vaultChosen !== undefined,
                  testId: `cd-bars-${value}`,
                }))}
              />
            </div>
            <span className="hl-muted">小節</span>
          </div>
          <input type="text" className="cd-input" aria-label="練習のテーマ" maxLength={200} value={theme}
            placeholder="例: R&B っぽい 16 分裏のバッキング。Dm9 から始まる 4 小節で"
            data-testid="cd-theme"
            onChange={(event) => { setTheme(event.target.value); setCopied(false); }} autoComplete="off" />
          {/* CD-3: borrow a Vault progression's chart; the length comes with it. */}
          {kind === "progression" ? null : <div className="cd-vault-pick">
            {vaultChosen ? <span className="cd-vault-chip" data-testid="cd-vault-chip">
              <span>進行: {vaultChosen.title}（{vaultChosen.bars} 小節）</span>
              <button type="button" aria-label="進行を外す" data-testid="cd-vault-clear"
                onClick={() => { setVaultChosen(undefined); setAskedBars(undefined); }}>×</button>
            </span> : <span className="cd-swap-wrap">
              <button type="button" ref={vaultOrigin} className="hl-quiet" data-testid="cd-use-vault"
                aria-haspopup="menu" aria-expanded={vaultOpen} aria-controls={vaultOpen ? vaultMenuId : undefined}
                onClick={() => setVaultOpen((open) => !open)}>Deck の進行を使う</button>
              <VaultProgressionMenu open={vaultOpen} items={vaultProgressions} originRef={vaultOrigin} menuId={vaultMenuId} emptyText="使える進行が Deck にありません"
                onPick={(progression) => { setVaultChosen(progression); setVaultOpen(false); setAskedBars(undefined); }}
                onClose={() => setVaultOpen(false)} />
            </span>}
          </div>}
        </section>
        <section className="cd-step">
          <h2><b>2</b>プロンプトをコピーして、AI に貼る</h2>
          <div className="cd-row">
            <button type="button" className="cd-copy" data-done={copied || undefined} data-testid="cd-copy-prompt"
              onClick={copyPrompt}>
              {copied ? "✓ コピーしました" : "プロンプトをコピー"}
            </button>
            <span className="hl-muted">{askedBars === undefined
              ? "ChatGPT・Claude・Gemini のどれでも。返事は、前後の文ごと全部コピーして構いません。"
              : `${askedBars} 小節で頼みました。ChatGPT・Claude・Gemini のどれでも。返事は、前後の文ごと全部コピーして構いません。`}</span>
          </div>
        </section>
        <section className="cd-step cd-step-grow">
          <h2><b>3</b>返事を貼る<small>{pasted ? `${lines} 行 · ${pasted.length.toLocaleString("ja-JP")} 文字` : "Ctrl + V"}</small></h2>
          <textarea className="cd-paste" data-testid="cd-paste" aria-label="AI の返事" spellCheck={false} value={pasted}
            data-error={errors ? true : undefined}
            onChange={(event) => { stopListening(); setPasted(event.target.value); setListened(false); }} />
        </section>
      </div>
      <div className="cd-create-right">
        {read === undefined ? <section className="cd-result">
          <h2>まだ何も貼っていません</h2>
          <p className="hl-muted">AI の返事を左に貼ると、読み取った練習がここに出ます。</p>
        </section> : errors ? <section className="cd-result" data-ok="false" data-testid="cd-read-errors">
          <h2><span className="cd-result-mark" data-ok="false">×</span>読み取れない所が {errors.length} つあります</h2>
          <div className="cd-row cd-repair-next">
            <button type="button" className="cd-new" data-testid="cd-copy-repair"
              onClick={() => void copy(buildRepairRequest(kind, errors, readJsonText), () => undefined, "直しの依頼をコピーしました")}>直しの依頼をコピー</button>
            <span className="hl-muted">AI に依頼を貼り、返ってきた JSON をもう一度 3 に貼ります。</span>
          </div>
          <ul className="cd-errors" aria-label="読み取れなかった項目" tabIndex={0}>
            {errors.map((error, index) => <li key={index}><code>{error.path}:</code>{" "}<span>{error.message}</span></li>)}
          </ul>
        </section> : progression ? <section className="cd-result" data-ok="true" data-testid="cd-read-ok">
          <h2><span className="cd-result-mark" data-ok="true">✓</span>読み取れました<small>コード進行 · {parsed!.chart.bars} 小節</small></h2>
          <p className="cd-preview-title">{progression.title}</p>
          <dl className="cd-preview-dl">
            <dt>メモ</dt><dd>{progression.memo?.trim() ? progression.memo : "—"}</dd>
          </dl>
          <div className="cd-chips">
            <span>{parseDrillKey(progression.key)?.label ?? progression.key}</span>
            <span>{progression.timeSignature}</span>
            <span>{progression.bpm} BPM</span>
            <span>押さえ方：コードごとに指定</span>
          </div>
          {/* V420-REL 1-2 f: the braces are the AI's notes; the reader shows the chart without them. */}
          <pre className="cd-prog-chart">{readProgressionVoicings(progression.chart).plain}</pre>
          <footer className="cd-create-action">
            <p className="hl-muted cd-right-note">取り込みの画面で聴いて、Deck に保存します。Custom Drill には残りません。</p>
            <div className="cd-row cd-row-end">
              <button type="button" className="cd-new" data-testid="cd-open-intake"
                onClick={() => onOpenTextIntake?.(textIntakeSeedOf(progression))}>テキスト取り込みで開く</button>
            </div>
          </footer>
        </section> : drillRead ? <section className="cd-result" data-ok="true" data-testid="cd-read-ok">
          <h2><span className="cd-result-mark" data-ok="true">✓</span>読み取れました<small>{drillRead.pack.kind === "sequence"
            ? `単音ライン · ${drillRead.chart.bars} 小節 · ${(drillRead.pack as Extract<typeof drillRead.pack, { kind: "sequence" }>).hand === "lh" ? "左手" : "右手"}`
            : `バッキング · ${drillRead.chart.bars} 小節 · 型 ${drillRead.pack.kind === "comping" ? drillRead.pack.pattern.rh.length : 0} 小節`}</small></h2>
          <>
            <p className="cd-preview-title">{drillRead.pack.title}</p>
            <dl className="cd-preview-dl">
              <dt>目的</dt><dd>{drillRead.pack.goal || "—"}</dd>
              <dt>意識する所</dt><dd>{drillRead.pack.focus || "—"}</dd>
            </dl>
            <div className="cd-chips">
              <span>{parseDrillKey(drillRead.pack.key)?.label ?? drillRead.pack.key}</span>
              <span>{drillRead.pack.timeSignature}</span>
              <span>{drillRead.pack.bpm} BPM</span>
              <span>{SLOT_LABEL[drillRead.pack.slotsPerBeat]}</span>
              {drillRead.pack.swing && drillRead.pack.swing > 0 ? <span>スウィング {Math.round(drillRead.pack.swing * 100)}%</span> : null}
              {drillRead.pack.kind === "sequence"
                ? <span>{drillRead.pack.hand === "lh" ? "左手で弾く" : "右手で弾く"}</span>
                : drillRead.pack.voicings ? <span>押さえ方：コードごとに指定</span> : <span>{shapeLabel(drillRead.pack)}</span>}
            </div>
            {askedBars !== undefined && drillRead.chart.bars !== askedBars
              ? <p className="cd-warn" data-testid="cd-bars-warn">頼んだのは {askedBars} 小節ですが、返事は {drillRead.chart.bars} 小節です。このままでも練習できます。</p>
              : null}
            {/* V430-FIX1d §2: the cards are all here, but the box keeps four rows and scrolls inside it. */}
            <div className="cd-chart-scroll">
              <ChartCards pack={drillRead.pack} chords={drillRead.chart.chords} voicings={drillVoicingsFor(drillRead.pack, drillRead.chart)} sound={sound} showNotes={drillRead.pack.kind === "comping"} />
            </div>
            {drillRead.pack.kind === "comping"
              ? <DrillLane pattern={drillRead.pack.pattern} slotsPerBeat={drillRead.pack.slotsPerBeat} beatsPerBar={beatsPerBarOf(drillRead.pack.timeSignature)} currentBar={-1} />
              : <SequenceLane lines={drillRead.pack.lines} slotsPerBeat={drillRead.pack.slotsPerBeat} beatsPerBar={beatsPerBarOf(drillRead.pack.timeSignature)}
                hand={drillRead.pack.hand} window="all" currentBar={-1} showNames flats={sequenceFlats(drillRead.pack.key)} />}
            {drillRead.warnings.length ? <section className="cd-warns" data-testid="cd-read-warnings">
              <h3>確かめてほしい所 {drillRead.warnings.length}<small>エラーではありません</small></h3>
              <ul className="cd-errors">
                {drillRead.warnings.map((warning, index) => <li key={index}><code>{warning.path}:</code>{" "}<span>{warning.message}</span></li>)}
              </ul>
              <p className="hl-muted">意図した経過音や跳躍なら、そのままで構いません。違う時は、AI に直させてください。</p>
              <div className="cd-row">
                <button type="button" className="hl-quiet" data-testid="cd-copy-warn-repair"
                  onClick={() => void copy(buildRepairRequest(kind, drillRead.warnings, drillRead.jsonText), () => undefined, "直しの依頼をコピーしました")}>直しの依頼をコピー</button>
              </div>
            </section> : null}
            <footer className="cd-create-action">
              <p className="hl-muted cd-right-note" id="cd-create-listen-status" role="status">{listened
                ? "お手本を最後まで聴きました。この練習を保存できます。"
                : listening ? "お手本を再生中。最後まで流れると保存できます。"
                  : "お手本を最後まで 1 回聴くと、保存できます。"}</p>
              <div className="cd-row cd-row-end">
                <button type="button" className="cd-listen" data-testid="cd-listen" onClick={() => void listen()}>
                  <span aria-hidden="true">{listening ? "■" : "▶"}</span> {listening ? "止める" : listened ? "もう一度聴く" : "お手本を聴く"}
                </button>
                <button type="button" className="cd-new" data-testid="cd-save" aria-describedby="cd-create-listen-status"
                  disabled={!listened || saving} onClick={() => void save()}>保存して練習</button>
              </div>
            </footer>
          </>
        </section> : null}
      </div>
    </div>
  </section>;
}

/** The chart's voicings (the create screen only shows them; the stage builds its own timeline). */
function drillVoicingsFor(pack: import("../../domain/customDrill/types").DrillPackV1, chart: import("../../domain/customDrill/chart").ReadChart) {
  return buildDrillTimeline(pack, chart, { bpm: pack.bpm }).voicings;
}

function sequenceFlats(key: string): boolean {
  const parsed = parseDrillKey(key);
  return parsed ? keyPrefersFlats(parsed) : false;
}