import { useEffect, useLayoutEffect, useRef } from "react";
import { FolderOpen } from "lucide-react";
import { Button } from "../../components/ui";
import type { CaptureAnalysisProgressStage } from "./captureRuntime";
import { captureEntryErrorText } from "./captureReadError";
export { captureEntryErrorText } from "./captureReadError";

/** What the dashed box shows. */
export type CaptureEntryState = "idle" | "over" | "loading" | "error";

export interface CaptureEntryProps {
  readonly state: CaptureEntryState;
  /** The reason the file could not be read (only used when state is "error"). */
  readonly error?: string;
  /** Which part of the reading is running (only used when state is "loading"). */
  readonly progressStage?: CaptureAnalysisProgressStage;
  readonly onCancelReading?: (() => boolean) | undefined;
  /** True while a draft is open: the text entry cannot be opened. */
  readonly textDisabled?: boolean;
  readonly onChooseMidi: () => void;
  readonly onOpenText: () => void;
  /** Left out where Live MIDI cannot be opened; the row is then not drawn. */
  readonly onOpenLiveMidi?: () => void;
}

/** The line shown while a file is being read. */
export function captureEntryProgressText(stage: CaptureAnalysisProgressStage | undefined): string {
  if (stage === "reading") return "MIDI を読み込んでいます…";
  if (stage === "finalizing") return "候補を準備しています…";
  return "コードを読み取っています…";
}

const STATUS_TEXT: Readonly<Record<Exclude<CaptureEntryState, "loading" | "error">, string>> = {
  idle: "MIDIファイルをここにドロップ",
  over: "放すと読み込みます",
};

const ROLL_ROWS = [8, 16, 24, 31] as const;
const ROLL_NOTES = Array.from({ length: 8 }, (_, column) => column).flatMap((column) =>
  ROLL_ROWS.flatMap((top, row) => ((column + row) % 4 === 3
    ? []
    : [{ key: `${column}-${row}`, left: column * 12.5 + 1, top: top + ((column * 3 + row) % 3) }])));

const LANE_NOTES = [
  { part: "melody", left: 2, width: 30, top: 6 },
  { part: "melody", left: 36, width: 22, top: 6 },
  { part: "melody", left: 62, width: 34, top: 6 },
  { part: "chord", left: 2, width: 46, top: 17 },
  { part: "chord", left: 52, width: 44, top: 17 },
  { part: "chord", left: 2, width: 46, top: 23 },
  { part: "chord", left: 52, width: 44, top: 23 },
  { part: "bass", left: 2, width: 22, top: 33 },
  { part: "bass", left: 27, width: 21, top: 33 },
  { part: "bass", left: 52, width: 44, top: 33 },
] as const;

const CHIPS = [
  { name: "F", fn: "sd" },
  { name: "G7", fn: "d" },
  { name: "Em", fn: "t" },
  { name: "Am", fn: "t" },
] as const;

function ImportArrow() {
  return (
    <svg className="lv-capture-zone-arrow" viewBox="0 0 24 24" width="52" height="52" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

function CaptureAlbum() {
  return (
    <div className="lv-capture-album" aria-hidden="true">
      <span className="lv-capture-disc" />
      <span className="lv-capture-jacket">
        <ImportArrow />
        <svg className="lv-capture-sleeve-moss" viewBox="0 0 320 320" fill="#33262c" focusable="false">
          <text x="19" y="44" fontFamily="Fraunces, serif" fontSize="34" fontWeight="700">Intake</text>
          <path d="M20 57H300" stroke="#33262c" strokeOpacity=".8" />
          {[0, 1, 2].map(column => (
            <g key={column} transform={`translate(${23 + column * 93} 0)`} fill={column === 1 ? "#33262c" : "var(--ce-stripe, #f5ede2)"}>
              {Array.from({ length: 7 }, (_, stripe) => (
                <path key={stripe} transform={`translate(${stripe * 8} 0)`}
                  d={`M0 ${272 - column * 30} V${164 - column * 19} q0 -36 46 -45 v47 q-40 10 -40 39 V${272 - column * 30}Z`} />
              ))}
            </g>
          ))}
          <g fontSize="15" fontWeight="650" textAnchor="middle">
            <text x="70" y="301">HarmoDeck</text>
            <text x="271" y="301">01</text>
          </g>
        </svg>
        <svg className="lv-capture-sleeve-art" viewBox="0 0 200 200" focusable="false">
          <rect x="11" y="11" width="178" height="178" rx="5" fill="none" stroke="#f6dfc4" strokeOpacity=".55" />
          <path d="M14 151c27-44 51-56 80-35 20 15 31 4 45-18 18-28 33-32 47-20v108H14Z" fill="#b35b49" />
          <path d="M14 169c29-37 66-45 102-20 25 18 45 10 70-22v59H14Z" fill="#624941" />
          <circle cx="147" cy="119" r="27" fill="none" stroke="#efd2b0" strokeWidth="2" />
          <path d="M14 183c30-21 56-26 90-11 29 13 55 10 82-9v23H14Z" fill="#3a3832" />
          <text x="22" y="45" fill="#291e1a" fontFamily="Georgia, serif" fontSize="25" fontWeight="700">Intake</text>
          <path d="M23 53h44m-44 5h27" stroke="#542d24" strokeOpacity=".72" />
        </svg>
      </span>
    </div>
  );
}

/** Do not repeat the heading when the parser only has a generic read error. */
function entryErrorReason(error: string | undefined): string {
  const reason = captureEntryErrorText(error);
  return /^MIDI(?: ?ファイル)? ?を読み込めませんでした。$/.test(reason)
    ? "MIDI ファイルの形式を確認するか、別のファイルで試してください。"
    : reason;
}

/** P23-11: the first screen of 取り込む. The box, the three steps, and the other two ways in. */
export function CaptureEntry({
  state,
  error,
  progressStage,
  onCancelReading,
  textDisabled = false,
  onChooseMidi,
  onOpenText,
  onOpenLiveMidi,
}: CaptureEntryProps) {
  const restoreChoice = useRef(false);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const noticeZoneRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const zone = noticeZoneRef.current;
    const main = document.getElementById("main-content");
    if (state !== "idle" || !zone || !main?.contains(zone) || typeof window.matchMedia !== "function") return;
    const dropTitle = zone.querySelector(".lv-capture-zone-title");
    if (!dropTitle) return;
    const compact = window.matchMedia("(min-width: 720px) and (max-width: 1099px) and (max-height: 780px)");
    const root = document.documentElement;
    const dock = ["--lv-capture-notice-top", "--lv-capture-notice-right", "--lv-capture-notice-width", "--lv-capture-notice-height"];
    const clear = () => {
      delete root.dataset.captureEntryNotice;
      dock.forEach((name) => root.style.removeProperty(name));
    };
    const place = () => {
      if (!compact.matches || !zone.isConnected) {
        clear();
        return;
      }
      const { left, top, right } = zone.getBoundingClientRect();
      const area = main.getBoundingClientRect();
      // This band contains the decorative sleeve, before the drop title or any action.
      const laneTop = Math.ceil(Math.max(top, area.top, 0) + 8);
      const laneLeft = Math.ceil(Math.max(left, area.left, 12) + 8);
      const laneRight = Math.floor(Math.min(right, area.right, window.innerWidth - 12) - 8);
      const laneBottom = Math.floor(Math.min(dropTitle.getBoundingClientRect().top, area.bottom, window.innerHeight) - 8);
      const width = Math.min(360, laneRight - laneLeft);
      const height = Math.min(148, laneBottom - laneTop);
      if (width < 280 || height < 84) {
        clear();
        return;
      }
      [laneTop, window.innerWidth - laneRight, width, height]
        .forEach((value, index) => root.style.setProperty(dock[index]!, `${value}px`));
      root.dataset.captureEntryNotice = "sleeve";
    };
    place();
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    [zone, dropTitle, main].forEach((element) => resize?.observe(element));
    compact.addEventListener("change", place);
    window.addEventListener("resize", place);
    main.addEventListener("scroll", place, { passive: true });
    return () => {
      resize?.disconnect();
      compact.removeEventListener("change", place);
      window.removeEventListener("resize", place);
      main.removeEventListener("scroll", place);
      clear();
    };
  }, [state]);
  useEffect(() => {
    if (!restoreChoice.current || (state !== "idle" && state !== "error")) return;
    restoreChoice.current = false;
    chooseRef.current?.focus({ preventScroll: true });
  }, [state]);
  return (
    <div className="lv-capture-entry">
      <section
        className="lv-capture-hero"
        aria-labelledby="capture-empty-title"
        data-zone-state={state}
        data-drop-target-state={state === "over" ? "active" : "idle"}
      >
        <div className="lv-capture-story">
          <p className="lv-section-kicker hd-catalogue">HD–01{"\u3000"} /{"\u3000"} CAPTURE</p>
          <h2 id="capture-empty-title" className="lv-capture-title">MIDI から<br />コード進行を拾う</h2>
          <p className="lv-capture-lead">曲の MIDI をドロップすると鳴っている音からコードを読み取ります。</p>
          <p className="lv-capture-lead">気に入った所をDeckに保存できます。</p>
          <p className="lv-capture-flow-caption" id="capture-flow-caption">取り込みの流れ</p>
          <ol className="lv-capture-flow" aria-labelledby="capture-flow-caption">
            <li className="lv-capture-step" data-step="1">
              <span className="lv-capture-step-head"><span className="lv-capture-step-n" aria-hidden="true">1</span><span className="lv-capture-step-name">MIDI をドロップ</span></span>
              <span className="lv-capture-step-text">曲まるごとでも、数小節でも</span>
              <span className="lv-capture-step-pic" aria-hidden="true">
                {ROLL_NOTES.map((note) => (
                  <i key={note.key} style={{ left: `${note.left}%`, width: "10.5%", top: `${note.top}px` }} />
                ))}
              </span>
            </li>
            <li className="lv-capture-step" data-step="2">
              <span className="lv-capture-step-head"><span className="lv-capture-step-n" aria-hidden="true">2</span><span className="lv-capture-step-name">パートを確かめる</span></span>
              <span className="lv-capture-step-text">コード・ベース・メロディを見分ける</span>
              <span className="lv-capture-step-pic" data-pic="lanes" aria-hidden="true">
                {LANE_NOTES.map((note, index) => (
                  <i key={index} data-part={note.part} style={{ left: `${note.left}%`, width: `${note.width}%`, top: `${note.top}px` }} />
                ))}
              </span>
            </li>
            <li className="lv-capture-step" data-step="3">
              <span className="lv-capture-step-head"><span className="lv-capture-step-n" aria-hidden="true">3</span><span className="lv-capture-step-name">選んで保存</span></span>
              <span className="lv-capture-step-text">気に入った所を、直して Deck へ</span>
              <span className="lv-capture-step-chips" aria-hidden="true">
                {CHIPS.map((chip) => <span key={chip.name} data-fn={chip.fn}>{chip.name}</span>)}
              </span>
            </li>
          </ol>
        </div>

        <div ref={noticeZoneRef} className="lv-capture-zone" data-testid="capture-entry-zone">
          {state === "error" ? (
            <>
              <CaptureAlbum />
              <svg className="lv-capture-zone-arrow lv-capture-error-icon" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7.5v5.5M12 16.2v.3" />
              </svg>
              <div role="alert" data-testid="capture-midi-read-error">
                <p className="lv-capture-zone-title">MIDI を読み込めませんでした</p>
                <p className="lv-capture-zone-help" data-selectable>{entryErrorReason(error)}</p>
              </div>
              <Button ref={chooseRef} variant="secondary" className="lv-capture-zone-button" data-testid="capture-retry-midi" onClick={onChooseMidi}>
                別のファイルを選ぶ
              </Button>
            </>
          ) : (
            <>
              {state === "loading" && !onCancelReading ? null : (
                <CaptureAlbum />
              )}
              <p className="lv-capture-zone-title" role="status" aria-live="polite">
                {state === "loading" ? captureEntryProgressText(progressStage) : STATUS_TEXT[state]}
              </p>
              {state === "loading" ? (
                <>
                  <div className="lv-capture-zone-progress" role="progressbar" aria-label="MIDI解析の進捗"><i /></div>
                  <p className="lv-capture-zone-help">少し待つと、次の画面が開きます</p>
                  {onCancelReading ? <Button variant="secondary" className="lv-capture-zone-button"
                    data-testid="capture-cancel-midi-reading" onClick={() => { restoreChoice.current = onCancelReading(); }}>
                    取り消す
                  </Button> : null}
                </>
              ) : null}
              {state === "over" ? <p className="lv-capture-zone-help">.mid ・ .midi</p> : null}
              {state === "idle" ? (
                <>
                  <p className="lv-capture-zone-help">.mid / .midi ・ この画面のどこにドロップしても読み込みます</p>
                  <div className="lv-capture-zone-actions">
                    <Button ref={chooseRef} variant="primary" className="lv-capture-zone-button" data-testid="capture-choose-midi" onClick={onChooseMidi}>
                      <FolderOpen aria-hidden="true" size={16} />ファイルを選ぶ
                    </Button>
                  </div>
                  <p className="lv-capture-zone-ease"><i aria-hidden="true" />コードとメロディが混ざっていても大丈夫。次の画面でパートを分けられます</p>
                </>
              ) : null}
            </>
          )}
        </div>
      </section>

      <section className="lv-capture-ways" aria-labelledby="capture-ways-title">
        <p className="lv-capture-ways-title" id="capture-ways-title">ほかの入れ方</p>
        <button type="button" className="lv-capture-way" data-testid="capture-entry-text" disabled={textDisabled} onClick={onOpenText}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <rect x="5" y="4" width="14" height="17" rx="2" />
            <rect x="9" y="2.5" width="6" height="3.5" rx="1" />
            <path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
          </svg>
          <span className="lv-capture-way-body">
            <span className="lv-capture-way-name">コード譜のテキストを貼り付け</span>
            <span className="lv-capture-way-text">Dm7 | G7 | Cmaj7 のように書いた進行を入れる</span>
          </span>
        </button>
        {onOpenLiveMidi ? (
          <button type="button" className="lv-capture-way" data-testid="capture-entry-live-midi" onClick={onOpenLiveMidi}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <rect x="3" y="7" width="18" height="10" rx="1.5" />
              <path d="M8 7v5M12 7v5M16 7v5" />
            </svg>
            <span className="lv-capture-way-body">
              <span className="lv-capture-way-name">鍵盤で弾いて拾う</span>
              <span className="lv-capture-way-text">Live MIDI で弾いた進行を、あとから保存</span>
            </span>
          </button>
        ) : null}
      </section>
    </div>
  );
}
