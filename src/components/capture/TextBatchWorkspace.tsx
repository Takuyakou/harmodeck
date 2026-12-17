import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PlayToggle } from "../PlayToggle";
import type { PlaybackRequest, PlayingSource } from "../../audio/playbackController";
import type { TextBatchEntry, TextBatchSplit } from "../../domain/textBatch";
import { displayKey } from "../../domain/displayLabels";
import { useVirtualRowWindow } from "../../views/vault/useVaultKeyboardSelection";
import { STANDARD_TEXT_PLACEHOLDER } from "./textIntakeExamples";

/**
 * V433 U20: the batch input and its list.
 *
 * The left pane stays the one input (a plain textarea: the batch screen needs no decorations); the right
 * pane is a list of the progressions read. The list draws only the rows in view, so 1,000 blocks scroll
 * as easily as ten.
 */
const ROW_HEIGHT = 80;
const LIST_PADDING = 10;

export interface TextBatchWorkspaceProps {
  readonly input: string;
  readonly disabled: boolean;
  readonly entries: readonly TextBatchEntry[];
  /** The same filtered entry objects the real save receives, before readiness validation. */
  readonly saveEntries: readonly TextBatchEntry[];
  readonly split: TextBatchSplit;
  /** While reading: where the reader is. */
  readonly progress?: { readonly done: number; readonly total: number };
  readonly reading: boolean;
  readonly saving: boolean;
  /** Blocks the whole-input limit refused (nothing was read). */
  readonly limitMessage?: string;
  /** A file is over the input: the input's frame lights up like the MIDI drop zone. */
  readonly dropActive: boolean;
  readonly onInput: (value: string) => void;
  /** Select the block's own place in the input and scroll to it. */
  readonly onGoToEntry: (entry: TextBatchEntry) => void;
  readonly onPreview: (entry: TextBatchEntry) => void;
  readonly requestOf: (entry: TextBatchEntry) => PlaybackRequest | undefined;
  readonly sourceOf: (entry: TextBatchEntry) => PlayingSource;
}

export function TextBatchWorkspace(props: TextBatchWorkspaceProps) {
  const { input, disabled, entries, progress, reading, saving, limitMessage, dropActive, onInput } = props;
  return (
    <div className="lv-text-intake-workspace" data-testid="standard-text-workspace" data-batch="true">
      <div className="lv-text-intake-grid" style={{ gridTemplateColumns: "minmax(0, 40fr) 12px minmax(0, 60fr)" }}>
        <section className="lv-text-intake-pane relative min-w-0 border-r border-[var(--lv-border)]"
          aria-label={"元テキストの入力"} data-batch-pane="input">
          <div className="lv-text-unified-head flex items-center gap-2.5 border-b border-[var(--lv-border)] px-3.5"
            style={{ height: 38, flex: "none" }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>{"入力"}</h2>
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, color: "var(--lv-capture-preview-muted, #7f90aa)" }}>
              {"`---` の行で区切ると、まとめて保存できます"}
            </span>
          </div>
          <div style={{ position: "relative", flex: 1, minHeight: 0, ...(dropActive ? DROP_FRAME : undefined) }}>
            <textarea id="text-progression-input" data-testid="text-progression-input"
              value={input} disabled={disabled} spellCheck={false} placeholder={STANDARD_TEXT_PLACEHOLDER}
              aria-label="進行テキスト" onChange={(event) => onInput(event.currentTarget.value)}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", resize: "none",
                padding: "8px 10px 8px 12px", border: 0, outline: "none", background: "transparent",
                color: "var(--lv-capture-preview-ink, #f2f6fc)", caretColor: "var(--lv-capture-preview-emphasis, #42d8c6)", fontFamily: "var(--font-mono)", fontSize: 13,
                lineHeight: "20px", whiteSpace: "pre-wrap", overflow: "auto", tabSize: 2 }} />
          </div>
        </section>
        <div className="lv-text-intake-col-splitter" aria-hidden="true" />
        <section className="lv-text-intake-pane min-w-0" aria-label={"読み込んだ進行の一覧"} data-testid="text-batch-list">
          <div className="lv-text-unified-head flex items-center gap-2.5 border-b border-[var(--lv-border)] px-3.5"
            style={{ height: 38, flex: "none" }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>{"一覧"}</h2>
            <span style={{ flex: 1 }} />
            <BatchHeadline entries={entries} progress={progress} reading={reading} limitMessage={limitMessage} />
          </div>
          {reading && progress !== undefined ? (
            <p data-testid="text-batch-reading" role="status" aria-live="polite"
              style={{ margin: 0, padding: "8px 14px", fontSize: 12, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>
              {`読んでいます… ${progress.done} / ${progress.total}`}
            </p>
          ) : null}
          {limitMessage === undefined ? (
            <BatchList {...props} />
          ) : (
            <p data-testid="text-batch-limit" role="alert" style={{ margin: 0, padding: "14px", fontSize: 13, color: "var(--lv-capture-preview-error-ink, #ffb3b8)" }}>
              {limitMessage}
            </p>
          )}
          {saving ? (
            <p role="status" aria-live="polite" style={{ margin: 0, padding: "0 14px 8px", fontSize: 12, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>
              {"保存しています…"}
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function BatchHeadline({ entries, progress, reading, limitMessage }: {
  readonly entries: readonly TextBatchEntry[];
  readonly progress?: { readonly done: number; readonly total: number };
  readonly reading: boolean;
  readonly limitMessage?: string;
}) {
  if (limitMessage !== undefined) return null;
  if (reading && progress !== undefined) {
    return <span data-testid="text-batch-count" style={{ fontSize: 12, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>{`${progress.done} / ${progress.total} 件`}</span>;
  }
  const broken = entries.filter((entry) => entry.state === "error").length;
  return (
    <span data-testid="text-batch-count" style={{ fontSize: 12, color: "var(--lv-capture-preview-muted, #a5b2c6)" }}>
      {broken > 0
        ? `${entries.length} 件の進行として読みました（うち ${broken} 件は直す所があります）`
        : `${entries.length} 件の進行として読みました`}
    </span>
  );
}

function BatchList(props: TextBatchWorkspaceProps) {
  const { entries, saveEntries } = props;
  const saveSelection = useMemo(() => new Set(saveEntries), [saveEntries]);
  const viewport = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(480);
  useLayoutEffect(() => {
    const measure = () => setHeight(Math.max(120, viewport.current?.clientHeight ?? 480));
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  const rowWindow = useVirtualRowWindow(entries.length, -1, ROW_HEIGHT, height, 4);
  return (
    <div ref={viewport} data-testid="text-batch-scroll" onScroll={rowWindow.onScroll}
      style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: `${LIST_PADDING}px 0` }}>
      {entries.length === 0 ? (
        <p style={{ margin: 0, padding: "0 14px", fontSize: 12, color: "var(--lv-capture-preview-muted, #7f90aa)" }}>
          {"`---` の行で区切ると、それぞれを 1 件の進行として読みます。"}
        </p>
      ) : null}
      <div style={{ height: entries.length * ROW_HEIGHT, position: "relative" }}>
        {entries.slice(rowWindow.start, rowWindow.end).map((entry) => (
          <BatchRow key={entry.block.index} entry={entry} top={entry.block.index * ROW_HEIGHT}
            excluded={entry.state === "ready" && !saveSelection.has(entry)} {...props} />
        ))}
      </div>
    </div>
  );
}

function BatchRow({ entry, top, excluded, onGoToEntry, requestOf, sourceOf }: TextBatchWorkspaceProps & {
  readonly entry: TextBatchEntry;
  readonly top: number;
  readonly excluded: boolean;
}) {
  const request = requestOf(entry);
  const broken = entry.state === "error";
  const parsedChords = entry.parsed?.spans ?? [];
  const previewChords = parsedChords.slice(0, 8);
  return (
    <div data-batch-row={entry.block.index} data-state={entry.state} data-save-excluded={excluded || undefined}
      style={{ position: "absolute", top, left: 0, right: 0, height: ROW_HEIGHT, display: "flex", alignItems: "center", gap: 8,
        padding: "0 12px", borderBottom: "1px solid rgb(150 170 195 / 12%)", background: broken ? "rgb(238 107 115 / 8%)" : undefined }}>
      <span aria-hidden="true" style={{ flex: "none", width: 4, height: 30, borderRadius: 2, background: broken ? "#ee6b73" : "#42d8c6" }} />
      <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
        <span data-testid="text-batch-name" style={{ fontSize: 13, fontWeight: 700, color: "var(--lv-capture-preview-ink, #f2f6fc)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {entry.name}
        </span>
        <span className="lv-text-batch-row-meta" style={{ display: "flex", gap: 8, minWidth: 0, fontSize: 11 }}>
          <span data-testid="text-batch-key" data-from-screen={entry.keyFromScreen ? "true" : undefined}
            style={{ color: entry.keyFromScreen ? "var(--lv-capture-preview-muted, #6f829c)" : "var(--lv-capture-preview-muted, #c4d6e6)", whiteSpace: "nowrap" }}>
            {entry.key === undefined ? "キー未確定" : displayKey(entry.key) ?? entry.key}
          </span>
          <span data-testid="text-batch-bpm" data-from-screen={entry.bpmFromScreen ? "true" : undefined}
            style={{ color: entry.bpmFromScreen ? "var(--lv-capture-preview-muted, #6f829c)" : "var(--lv-capture-preview-muted, #c4d6e6)", whiteSpace: "nowrap" }}>
            {entry.bpm === undefined ? "BPM 未設定" : `${entry.bpm} BPM`}
          </span>
          {broken ? null : <span style={{ color: "var(--lv-capture-preview-muted, #7f90aa)", whiteSpace: "nowrap" }}>{`${entry.bars} 小節`}</span>}
          {broken ? (
            <span data-testid="text-batch-error" style={{ color: "var(--lv-capture-preview-error-ink, #ffb3b8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {entry.message}
            </span>
          ) : null}
        </span>
        {broken ? null : <span data-testid="text-batch-chords" className="lv-text-batch-chips">
          <span className="sr-only">{entry.chordsText}</span>
          {previewChords.map((span, index) => <span aria-hidden="true" key={index} className="lv-text-batch-chip">{span.chord.label}</span>)}
          {parsedChords.length > previewChords.length ? <span aria-hidden="true" className="lv-text-batch-chip">…</span> : null}
        </span>}
      </div>
      {entry.likes === undefined && !excluded ? null : (
        <div className="lv-text-batch-row-status">
          {entry.likes === undefined ? null : <span className="lv-text-batch-likes-count" data-testid="text-batch-entry-likes">{`いいね ${entry.likes}`}</span>}
          {excluded ? <span className="lv-text-batch-excluded" data-testid="text-batch-excluded">保存対象外</span> : null}
        </div>
      )}
      {broken ? (
        <button type="button" data-testid="text-batch-go-to" onClick={() => onGoToEntry(entry)}
          style={GO_BUTTON}>{"その行へ"}</button>
      ) : request === undefined ? null : (
        <PlayToggle source={sourceOf(entry)} request={request} playLabel="この進行を鳴らす" stopLabel="止める"
          showLabel={false}
          className="lv-button-ghost inline-flex min-h-8 items-center justify-center px-2" />
      )}
    </div>
  );
}

/** V433 U20: the input's frame while a file is over it (the MIDI drop zone's own look). */
const DROP_FRAME: CSSProperties = {
  boxShadow: "inset 0 0 0 2px #42d8c6",
  background: "rgb(66 216 198 / 8%)",
};

const GO_BUTTON: CSSProperties = {
  flex: "none", height: 26, padding: "0 10px", border: "1px solid rgb(150 170 195 / 34%)", borderRadius: 7,
  background: "transparent", color: "var(--lv-capture-preview-muted, #c4d6e6)", fontSize: 11, whiteSpace: "nowrap",
};
