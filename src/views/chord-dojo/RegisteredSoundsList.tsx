import { useEffect, useRef, useState } from "react";
import { formatMidiNoteForDisplay } from "../../components/music-keyboard/noteDisplay";
import { HoverTip } from "../../components/ui/HoverTip";
import { displayChordLabel } from "../../ui/chordText";
import { courseNoteNames } from "./courseNoteNames";
import { useDojoListAudition } from "./dojoListAudition";
import type { VaultProgression } from "../../domain/chordDojo/collect";
import "./registeredSoundsList.css";

export type RegisteredSound = Readonly<{ id: string; label: string; notes: readonly number[]; status: string }>;
export type RegisteredListState = Readonly<{ query: string; page: number }>;
const pageSize = 6;

const normalize = (text: string) => text.normalize("NFKC").replace(/♯/g, "#").replace(/♭/g, "b").toLowerCase().trim();
const noteAliases = (note: number) =>
  (["flat", "sharp"] as const).map((style) => formatMidiNoteForDisplay(note, "scientific", style));

/** Only derives a view; never sorts or updates a registered voicing or its history. */
export function registeredPage(rows: readonly RegisteredSound[], state: RegisteredListState) {
  const terms = normalize(state.query).split(/\s+/).filter(Boolean);
  const matches = terms.length === 0 ? rows : rows.filter(({ label, notes }) => {
    const index = normalize([label, displayChordLabel(label), ...notes.flatMap(noteAliases)].join(" "));
    return terms.every((term) => index.includes(term));
  });
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.max(0, Math.min(state.page, pages - 1));
  return { rows: matches.slice(page * pageSize, (page + 1) * pageSize), count: matches.length, pages, page };
}

export function RegisteredSoundsList({ rows, state, onChange, onPractice, onOpenDeck, themeSources, themeBusy, onTheme }: {
  readonly rows: readonly RegisteredSound[];
  readonly state: RegisteredListState;
  readonly onChange: (state: RegisteredListState) => void;
  readonly onPractice: (id: string) => void;
  readonly onOpenDeck?: () => void;
  readonly themeSources: ReadonlyMap<string, readonly VaultProgression[]>;
  readonly themeBusy: boolean;
  readonly onTheme: (key: string) => void;
}) {
  const [draft, setDraft] = useState(state.query);
  const find = useRef<HTMLInputElement>(null);
  const view = registeredPage(rows, state);
  const audition = useDojoListAudition();
  useEffect(() => {
    if (view.page !== state.page) onChange({ ...state, page: view.page });
  }, [onChange, state, view.page]);
  return <section className="dojo-registered-list" aria-label="保存したボイシング">
    {rows.length === 0
      ? <div className="dojo-registered-empty">
        <p>登録した音はまだありません。進行ページで保存した音・元MIDI・カスタムを使ったコードがここに出ます。</p>
        {onOpenDeck ? <button type="button" onClick={onOpenDeck}>Deck を開く</button> : null}
      </div>
      : <>
        {audition.failed ? <p role="status">試聴を再生できませんでした。</p> : null}
        <form className="dojo-registered-search" role="search" aria-label="登録した音を絞り込む" onSubmit={(event) => {
          event.preventDefault();
          audition.stop();
          onChange({ query: draft.trim(), page: 0 });
        }}>
          <label htmlFor="dojo-registered-find">絞り込み</label>
          <input ref={find} type="search" id="dojo-registered-find" placeholder="コード名・音名" autoComplete="off"
            data-focus-key="registered:search" value={draft} onChange={(event) => setDraft(event.currentTarget.value)} />
          <button type="submit">検索</button>
          {draft || state.query ? <button type="button" onClick={() => {
            audition.stop();
            setDraft("");
            onChange({ query: "", page: 0 });
            find.current?.focus();
          }}>クリア</button> : null}
        </form>
        <p className="dojo-registered-count" role="status" aria-atomic="true">
          {view.count === 0 ? "検索条件に合う音はありません。" :
            `${view.count} 件 · ${view.page + 1} / ${view.pages} ページ`}
        </p>
        {view.count > 0 ? <div className="dojo-list dojo-r6-track-list" data-testid="registered-results">
          {view.rows.map((row, index) => {
            const sources = themeSources.get(row.id) ?? [];
            const name = displayChordLabel(row.label);
            const active = audition.isActive(row.id);
            return <article className="dojo-card" key={row.id}>
              <span className="keys-track-no" aria-hidden="true">{String(view.page * pageSize + index + 1).padStart(2, "0")}</span><h2>{name}</h2>
              <span className="dojo-badge">{row.status}</span>
              <p className="dojo-muted">{courseNoteNames(row.notes)}</p>
              <div className="dojo-saved-secondary">
                <button type="button" data-focus-key={`practice:${row.id}`} data-focus-fallback="registered:search"
                  onClick={() => onPractice(row.id)}>これを練習する</button>
                <button type="button" aria-label={`${name}を試聴`} aria-pressed={active} onClick={() => audition.play(row.id,
                  row.notes.map((pitch) => ({ pitch, startBeat: 0, durationBeats: 2, velocity: 90 })))}>{active ? "止める" : "試聴"}</button>
              </div>
              {sources.length === 1 ? <button type="button" className="lv-tip-host" disabled={themeBusy}
                onClick={() => onTheme(sources[0]!.key)}>今日のテーマにする<HoverTip end>{sources[0]!.displayName ?? sources[0]!.name}</HoverTip></button> : sources.length > 1 ? (
                  <details className="dojo-saved-details">
                    <summary>今日のテーマにする</summary>
                    <div>{sources.map((source) => <p key={source.key}><button type="button" disabled={themeBusy} onClick={() => onTheme(source.key)}>{source.displayName ?? source.name}</button></p>)}</div>
                  </details>
                ) : null}
            </article>;
          })}
        </div> : null}
        {view.pages > 1 ? <nav className="dojo-registered-pagination" aria-label="登録した音のページ">
          <button type="button" disabled={view.page === 0} onClick={() => { audition.stop(); onChange({ ...state, page: view.page - 1 }); }}>前のページ</button>
          <button type="button" disabled={view.page >= view.pages - 1} onClick={() => { audition.stop(); onChange({ ...state, page: view.page + 1 }); }}>次のページ</button>
        </nav> : null}
      </>}
  </section>;
}
