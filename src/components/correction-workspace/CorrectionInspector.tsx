import { ChordName } from "../ChordName";
import { PlayingMark, HoverTip } from "../ui";
import { displayChordLabel } from "../../ui/chordText";
import { useLayoutEffect, useRef, useState } from "react";
import { Trash2, Volume2 } from "lucide-react";
import type { ChordSymbol } from "../../domain/types";
import { noteNameFromPitchClass } from "../../domain/chords";
import type { CorrectionCard, CorrectionNote } from "../../domain/correction/correctionModel";
import { noteLabel } from "../../domain/correction/correctionModel";
import { chordToneDiff, nameCandidatesFor } from "../../domain/correction/nameCandidates";
import type { CardHarmony } from "./cardHarmony";

/**
 * The right-hand panel for the selected card (spec v2.3 §4.4, §6.3, §6.4, §7.5), in the P10.2
 * §10.3 order: name, review reasons, A/B, notes, chord tones (only when they differ,
 * addendum 1 §3), card actions.
 *
 * P26 C3 R9-8/R9-9: 「確かめる」 and 「音を直す」 both keep the join/split/rename actions and
 * the card's name. The note's add/remove is 「音を直す」 only, and then 「鳴らす音」 rises above
 * the card actions. The right panel's own 「元に戻す」 is gone from the progression page (the
 * tool row keeps it); 「このカードを元に戻す」 and 「聴き比べ」 show only once the card changed.
 */
export interface CorrectionInspectorProps {
  progression?: { singleCard?:boolean; names:ChordSymbol[];alignNotes:boolean;onAlignNotes:(value:boolean)=>void;changed:boolean;onReset:()=>void;onDeleteCard:(kind:import("../../domain/progressionEditing/contextActions").DeleteChordMode)=>void;
    /** V410-01: the chord and the notes this card had when the edit session began. */
    startChip?: { name: ChordSymbol; onChoose: () => void } };
  card: CorrectionCard;
  notes: readonly CorrectionNote[];
  /** P26 C3 R9-8: 「確かめる」 (check) or 「音を直す」 (edit). */
  mode: "check" | "edit";
  playing: "source" | "card" | null;
  onPlaySource: () => void;
  onPlayCard: () => void;
  onDelete: (ids: string[]) => void;
  onRestore: (ids: string[]) => void;
  onAddPitchClass: (pitchClass: number) => void;
  onSelectShortSame: (noteId: string) => void;
  shortSameCount: (noteId: string) => number;
  onEditNotes: () => void;
  onChooseName: (name: ChordSymbol) => void;
  onOpenCandidates?: (names: readonly ChordSymbol[]) => void;
  /** P10.1 §11.2: take what the notes read as (a typed name's suggestion). */
  onUseSuggestedName: (name: ChordSymbol) => void;
  onTypeName: () => void;
  onReviewed: () => void;
  onMergePrevious?: () => void;
  onMergeNext?: () => void;
  onSplit: () => void;
  /** P17-01 §3.3: the MIDI capture's two delete modes (the progression page keeps its four). */
  onDeleteCard?: (mode: "extend-previous" | "extend-next") => void;
  /** P17-01 §3.3: disabled when the song has only one card. */
  cardCount?: number;
  cardPosition?: number;
  canUndo: boolean;
  onUndo: () => void;
  /** Spec §12: other cards with the same notes that still have the old name. */
  sameFix?: { count: number; onApply: () => void };
  /** V411-02 §3-3-2: the selected card's degree and function colour (`--lv-fn-*`), as the timeline draws them. */
  harmony?: CardHarmony | undefined;
  /** V411-02 §3-3-2: false hides the degree text; the colour dot stays. */
  showDegree?: boolean;
}

export function CorrectionInspector(props: CorrectionInspectorProps) {
  const { card, notes, mode } = props;
  const editing = mode === "edit";
  const [picking, setPicking] = useState(false);
  const warnIds = new Set(card.reviewReasons.flatMap((reason) => reason.noteIds));
  const names = props.progression?.names ?? nameCandidatesFor(card, notes);
  const diff = chordToneDiff(card.name, notes);
  const extraTones = diff.currentTones.filter((tone) => !diff.chordTones.includes(tone));
  // One row per pitch (spec v2.4 §4.4): a held-over note and a new one of the same pitch are one row.
  const rows = [...new Set(notes.map((note) => note.pitch))].sort((a, b) => b - a).map((pitch) => {
    const same = notes.filter((note) => note.pitch === pitch);
    return { pitch, notes: same, lead: same.find((note) => note.used) ?? same[0]! };
  });
  // R9-9: the progression page shows 「聴き比べ」 and 「このカードを元に戻す」 once this card changed;
  // the MIDI capture keeps both (its history is shallow right after the import).
  const changed = props.progression ? props.progression.changed : true;
  // R9-7: only a list that really continues is faded at its bottom edge.
  const notesRef = useRef<HTMLUListElement>(null);
  const [notesOverflow, setNotesOverflow] = useState(false);
  useLayoutEffect(() => {
    const element = notesRef.current;
    if (!element) return;
    const update = () => setNotesOverflow(element.scrollHeight > element.clientHeight + 1);
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [rows.length, props.mode]);

  const notesSection = (
    <section data-testid="correction-notes-section">
      <div className="lv-cw-row-between">
        <h4 className="lv-cw-h4">鳴らす音</h4>
        {editing ? (
          <button type="button" className="lv-cw-btn" data-kind="accent" aria-expanded={picking} onClick={() => setPicking((value) => !value)} data-testid="correction-add-note">
            ＋ 音を足す
          </button>
        ) : null}
      </div>
      {editing && picking ? (
        <div className="lv-cw-add-row" role="group" aria-label="足す音を選ぶ">
          {Array.from({ length: 12 }, (_, pc) => (
            <button key={pc} type="button" onClick={() => { props.onAddPitchClass(pc); setPicking(false); }}>{noteNameFromPitchClass(pc)}</button>
          ))}
        </div>
      ) : null}
      <ul ref={notesRef} className="lv-cw-nlist" data-testid="correction-note-list" data-editing={editing || undefined} data-compact={!editing || undefined} data-overflow={notesOverflow || undefined}>
        {editing ? rows.map(({ pitch, notes: same, lead }) => {
          const used = same.filter((note) => note.used);
          const manualOnly = same.every((note) => note.provenance === "MANUAL_ADDED");
          const moved = Boolean(props.progression&&same.some(note=>note.originalPitch!==undefined));
          return (
            <li key={pitch} className="lv-cw-nrow" data-used={used.length > 0 || undefined}>
              <span className="lv-cw-nrow-pitch" data-kind={manualOnly||moved ? "manual" : same.some((note) => warnIds.has(note.id)) ? "warn" : used.length ? lead.roleHint === "bass" ? "bass" : "harmony" : "off"}>
                {noteLabel(pitch)}
              </span>
              <span className="lv-cw-nrow-why">{noteWhy(lead)}{same.length > 1 ? `・${same.length}つ` : ""}</span>
              {manualOnly ? (
                <button type="button" className="lv-cw-tog" onClick={() => props.onDelete(same.map((note) => note.id))}>{props.progression?"外す":"消す"}</button>
              ) : used.length ? (
                <button type="button" className="lv-cw-tog" onClick={() => props.onDelete(used.map((note) => note.id))}>外す</button>
              ) : (
                <button type="button" className="lv-cw-tog" data-out onClick={() => props.onRestore(same.map((note) => note.id))}>戻す</button>
              )}
            </li>
          );
        }) : (() => {
          // V410-01-fix-2: 確かめる shows two compact rows (和音 / ベース) plus 外した, one chip per pitch.
          const usedRows = rows.filter((row) => row.notes.some((note) => note.used));
          const harmonyRows = usedRows.filter((row) => row.lead.roleHint !== "bass");
          const bassRows = usedRows.filter((row) => row.lead.roleHint === "bass");
          const offRows = rows.filter((row) => !row.notes.some((note) => note.used));
          const chip = ({ pitch, notes: same, lead }: (typeof rows)[number], off: boolean) => {
            const manualOnly = same.every((note) => note.provenance === "MANUAL_ADDED");
            const moved = Boolean(props.progression&&same.some(note=>note.originalPitch!==undefined));
            return (
              <span key={pitch} className="lv-cw-nrow lv-cw-nchip" data-used={off ? undefined : true}>
                <span className="lv-cw-nrow-pitch" data-kind={manualOnly||moved ? "manual" : same.some((note) => warnIds.has(note.id)) ? "warn" : off ? "off" : lead.roleHint === "bass" ? "bass" : "harmony"}>
                  {noteLabel(pitch)}
                </span>
                {off ? <span className="sr-only">外した</span> : null}
              </span>
            );
          };
          const group = (kind: "harmony" | "bass" | "off", label: string, groupRows: typeof rows) => groupRows.length ? (
            <li className="lv-cw-ngroup" data-group={kind}>
              <span className="lv-cw-ngroup-label">{label}</span>
              <span className="lv-cw-ngroup-chips">{groupRows.map((row) => chip(row, kind === "off"))}</span>
            </li>
          ) : null;
          return <>{group("harmony", "和音", harmonyRows)}{group("bass", "ベース", bassRows)}{group("off", "外した", offRows)}</>;
        })()}
      </ul>
    </section>
  );

  return (
    <div className="lv-cw-insp-body" aria-live="polite" data-testid="correction-inspector" data-mode={mode}>
      <div>
        {/* V411-02 §3-3-2: one header row — the eyebrow left, the state's badge on the right edge. */}
        <div className="lv-cw-insp-head-row">
          <p className="lv-cw-eyebrow">選んだカード
            {props.cardPosition !== undefined && props.cardCount ? (
              <b className="lv-r6-card-count" data-testid="correction-card-position" aria-label={`${props.cardCount} 枚中 ${props.cardPosition} 枚目`}>
                {String(props.cardPosition).padStart(2, "0")} / {String(props.cardCount).padStart(2, "0")}
              </b>
            ) : null}
          </p>
          {!props.progression ? (
            <span className="lv-cw-name-tag lv-tip-host" data-user={card.nameSource !== "auto" || undefined} data-source={card.nameSource} data-testid="correction-name-tag">
              {card.nameSource === "typed" ? "手入力で固定" : card.nameSource === "chosen" ? "候補から選択" : "自動判定"}
              <HoverTip placement="bottom" end className="lv-tip-wrap">
                {card.nameSource === "typed" ? "手入力したコードです。音を直してもコードは変わりません"
                  : card.nameSource === "chosen" ? "候補から選んだコードです。音を直すと自動判定に戻ります"
                    : "音から自動判定しています。音を直すと再判定されます"}
              </HoverTip>
            </span>
          ) : (
            <>
              {props.progression.changed ? <span className="lv-cw-change-pill" data-testid="correction-changed-tag">変更</span> : null}
              <button type="button" className="lv-cw-btn lv-r6-inspector-audition"
                data-testid="progression-inspector-audition" aria-label="選んだカードを試聴"
                aria-pressed={props.playing === "card"} onClick={props.onPlayCard}>
                {props.playing === "card" ? <PlayingMark /> : <Volume2 aria-hidden="true" size={16} />}
                試聴
              </button>
            </>
          )}
        </div>
        <div className="lv-cw-insp-name-row">
          <h3 className="lv-cw-insp-name" data-testid="correction-inspector-name">{displayChordLabel(card.name.label)}</h3>
          {props.harmony ? (
            <span className="lv-cw-harmony" data-fn={props.harmony.role || undefined} data-testid="correction-inspector-harmony">
              {props.harmony.role ? <i className="lv-cw-harmony-dot" aria-hidden="true" /> : null}
              {props.showDegree ?? true ? <span className="lv-cw-harmony-degree">{props.harmony.degree}</span> : null}
            </span>
          ) : null}
        </div>
        <div className="lv-cw-selected-meta">
          <p className="lv-cw-muted">
            {card.bar}小節{card.beat}拍から・{formatBeats(card.duration)}拍{card.attacks > 1 ? `・打ち直し ×${card.attacks}` : ""}
          </p>
          {props.onOpenCandidates && names.length > 0 ? (
            <button type="button" className="lv-cw-btn lv-cw-candidate-open" aria-haspopup="dialog"
              data-testid="correction-candidate-open" onClick={() => props.onOpenCandidates?.(names)}>
              コード候補を聴く
            </button>
          ) : null}
        </div>
        {!props.progression && card.reviewed && !card.reviewReasons.length ? <p className="lv-cw-muted" data-testid="correction-reviewed-note">このままでよい にしたカード</p> : null}
        {card.nameUnreadable ? <p className="lv-cw-name-note" data-testid="correction-name-unreadable">音からコードを決められません（前のコードのまま）</p> : null}
        {card.suggestedName ? (
          <p className="lv-cw-name-note" data-testid="correction-name-suggestion">
            音からの判別：<b>{card.suggestedName.label}</b>
            <button type="button" className="lv-cw-btn" onClick={() => props.onUseSuggestedName(card.suggestedName!)}>このコードにする</button>
          </p>
        ) : null}
      </div>

      {card.noteWarning ? <div className="lv-cw-reason" role="status"><b>{card.noteWarning}</b></div> : null}
      {card.reviewReasons.length ? card.reviewReasons.map((reason) => (
        <div key={reason.kind} className="lv-cw-reason" data-testid="correction-review-reason">
          <b>要確認</b>
          <span>{reason.text}</span>
          <div className="lv-cw-actions">
            {reason.kind === "melody" && editing ? (
              <button type="button" className="lv-cw-btn" onClick={() => props.onDelete(reason.noteIds)}>
                {noteLabel(notes.find((note) => note.id === reason.noteIds[0])?.pitch ?? 60)} を外す
              </button>
            ) : null}
            {reason.kind === "percussion" && reason.noteIds[0] ? (
              <button type="button" className="lv-cw-btn" onClick={() => props.onSelectShortSame(reason.noteIds[0]!)}>
                同じ高さの短い音を選ぶ（{props.shortSameCount(reason.noteIds[0])}個）
              </button>
            ) : null}
            {reason.kind === "same-chord-split" && props.onMergeNext ? (
              <button type="button" className="lv-cw-btn" data-kind="accent" onClick={props.onMergeNext}>次のカードと結合</button>
            ) : <button type="button" className="lv-cw-btn" onClick={props.onEditNotes}>音を直す</button>}
            <button type="button" className="lv-cw-btn" onClick={props.onReviewed} data-testid="correction-reviewed">このままでよい</button>
          </div>
        </div>
      )) : null}

      {/* R9-8: in 「音を直す」 the notes field takes the top of the panel, above the card actions. */}
      {editing ? notesSection : null}

      <section>
        <h4 className="lv-cw-h4">カードの操作</h4>
        <div className="lv-cw-actions" role="group" aria-label="カードの操作" data-testid="correction-card-actions">
          <button type="button" className="lv-cw-btn" data-merge="previous" aria-label="前のカードと結合" onClick={props.onMergePrevious} disabled={!props.onMergePrevious}>
            <span className="lv-cw-merge-full">前のカードと結合</span><span className="lv-cw-merge-compact" aria-hidden="true">前と結合</span>
          </button>
          <button type="button" className="lv-cw-btn" data-merge="next" aria-label="次のカードと結合" aria-keyshortcuts="M" onClick={props.onMergeNext} disabled={!props.onMergeNext}>
            <span className="lv-cw-merge-full">次のカードと結合</span><span className="lv-cw-merge-compact" aria-hidden="true">次と結合</span> <kbd>M</kbd>
          </button>
          <button type="button" className="lv-cw-btn" onClick={props.onSplit}>
            {props.progression?"2つに分割":"分ける"} <kbd>S</kbd>
          </button>
          <button type="button" className="lv-cw-btn lv-tip-host" onClick={props.onTypeName}>
            コードを入力 <kbd>F2</kbd>
            <HoverTip placement="top" className="lv-tip-wrap">コード名を直接入力して書き換えます</HoverTip>
          </button>
          {/* V410-01: 「このカードを元に戻す」 lives in the save footer now, not halfway down this panel. */}
          {/* R9-9: the right panel's own undo is gone from the progression page (the tool row keeps it). */}
          {!props.progression ? <button type="button" className="lv-cw-btn lv-tip-host" onClick={props.onUndo} disabled={!props.canUndo} data-testid="correction-inspector-undo">元に戻す <kbd>Ctrl+Z</kbd><HoverTip>元に戻す（Ctrl+Z）</HoverTip></button> : null}
          {props.progression || props.onDeleteCard ? (
            <details className="lv-cw-danger-menu lv-cw-insp-delete">
              {/* V411-02 §3-3-1: 「カードを消す」 needs no chip. */}
              <summary className="lv-cw-btn" data-danger><Trash2 aria-hidden="true" size={16} /><span>カードを消す</span> <kbd>Del</kbd></summary>
              <div className="lv-cw-delete-menu">
                {(props.progression
                  ? ([['extend-previous','消して前を伸ばす','前のカードがこの長さまで伸びる'],['extend-next','消して次を伸ばす','次のカードがここから始まる'],['close-gap','消して詰める','後ろのカードが前に詰まる'],['replace-no-chord','無音（N.C.）にする','長さはそのまま、音を鳴らさない']] as const)
                  : ([['extend-previous','消して前を伸ばす','前のカードがこの長さまで伸びる'],['extend-next','消して次を伸ばす','次のカードがここから始まる']] as const)
                ).map(([kind,label,hint])=>(
                  <button key={kind} type="button" className="lv-cw-btn" data-danger disabled={props.progression ? (props.progression.singleCard && kind !== 'replace-no-chord') : (props.cardCount ?? 2) <= 1} onClick={()=>props.progression ? props.progression.onDeleteCard(kind) : props.onDeleteCard!(kind as 'extend-previous'|'extend-next')}><span>{label}</span><small>{hint}</small></button>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </section>

      <section>
        <h4 className="lv-cw-h4">コードの候補</h4>
        {props.progression ? (
          <div className="lv-cw-align">
            <label className="lv-cw-check"><input className="lv-cw-check-input" type="checkbox" checked={props.progression.alignNotes} onChange={event=>props.progression!.onAlignNotes(event.target.checked)}/>鳴らす音も作り直す</label>
            <p className="lv-cw-muted" data-testid="correction-align-notes-hint">
              {props.progression.alignNotes
                ? "候補を選ぶと音も作り直します"
                : "通常候補は名前だけ替えます"}
            </p>
          </div>
        ) : null}
        <div className="lv-cw-alts" data-testid="correction-name-candidates">
          {props.progression?.startChip ? (
            <button
              type="button"
              className="lv-cw-alt lv-tip-host"
              data-start
              aria-label="開始時: 編集を始めた時のコード名と鳴らす音に戻します"
              onClick={props.progression.startChip.onChoose}
            >
              <span className="lv-cw-alt-start">開始時</span>
              <ChordName className="lv-cw-alt-name" label={props.progression.startChip.name.label} />
              <HoverTip placement="top">編集を始めた時のコード名と鳴らす音に戻します</HoverTip>
            </button>
          ) : null}
          {names.map((name, index) => (
            <button
              key={name.label}
              type="button"
              className="lv-cw-alt"
              aria-pressed={name.label === card.name.label}
              aria-label={index < 9 ? `${name.label}（${index + 1} を押しても選べます）` : name.label}
              onClick={() => props.onChooseName(name)}
            >
              {index < 9 ? <span className="lv-cw-alt-no">{index + 1}</span> : null}
              {/* P23-16 W5: the candidate names as every chord name is shown (root large, ♯ ♭). */}
              <ChordName className="lv-cw-alt-name" label={name.label} />
            </button>
          ))}
        </div>
        {props.sameFix ? (
          <button type="button" className="lv-cw-btn" data-kind="accent" onClick={props.sameFix.onApply} data-testid="correction-same-fix">
            同じ音の他の {props.sameFix.count} か所にも反映
          </button>
        ) : null}
      </section>

      {changed ? (
        <section>
          <h4 className="lv-cw-h4">聴き比べ</h4>
          <div className="lv-cw-ab">
            <button type="button" className="lv-cw-btn lv-tip-host" aria-pressed={props.playing === "source"} data-playing={props.playing === "source" ? "true" : undefined} onClick={props.onPlaySource} data-testid="correction-play-source">{props.playing === "source" ? <PlayingMark /> : "▶"} {props.progression ? "A 保存してある音" : "A 元の音"}<HoverTip placement="top">区間に鳴っている音すべて（A）</HoverTip></button>
            <button type="button" className="lv-cw-btn lv-tip-host" aria-pressed={props.playing === "card"} data-playing={props.playing === "card" ? "true" : undefined} onClick={props.onPlayCard} data-testid="correction-play-card">{props.playing === "card" ? <PlayingMark /> : "▶"} {props.progression ? "B 今の音" : "B カードの音"}<HoverTip placement="top">保存すると鳴る音（B）</HoverTip></button>
          </div>
        </section>
      ) : null}

      {editing ? null : notesSection}

      {diff.addable.length || extraTones.length ? (
        // P10.2 addendum 1 §3: the name's tones from the root; the missing ones dashed (press to add).
        <section data-testid="correction-tones">
          <h4 className="lv-cw-h4 lv-tip-host">構成音との違い（参考）
            <HoverTip placement="bottom" start className="lv-tip-wrap">点線の音は、コードの構成音にあって今の音に無い音です。押すと足せます。省くのが普通の音もあるので、足すかどうかは耳で決めてください。</HoverTip>
          </h4>
          <div className="lv-cw-chips-row" data-testid="correction-addable">
            {diff.chordTones.map((tone) => diff.addable.includes(tone) && editing ? (
              <button key={tone} type="button" className="lv-cw-tone" data-add onClick={() => props.onAddPitchClass(pitchClassOf(tone))}>＋{tone}</button>
            ) : <span key={tone} className="lv-cw-tone">{tone}</span>)}
          </div>
          {extraTones.length ? (
            <div className="lv-cw-chips-row" data-testid="correction-extra-tones">
              <span className="lv-cw-muted">コードにない音</span>
              {extraTones.map((tone) => <span key={tone} className="lv-cw-tone" data-extra>{tone}</span>)}
            </div>
          ) : null}
        </section>
      ) : null}

    </div>
  );
}

/** R9-7: 「使っている」 is no longer written on every row; only a removed note says 「外した」. */
function noteWhy(note: CorrectionNote): string {
  const moved = note.originalPitch !== undefined ? `元は ${noteLabel(note.originalPitch)}` : "";
  const role = note.roleHint === "melody" ? "メロディの Voice" : note.roleHint === "bass" ? "ベース" : note.roleHint === "percussion" ? "短い繰り返し" : "";
  const added = note.provenance === "MANUAL_ADDED" ? "手動で足した音" : "";
  const parts = [moved, role, added, note.used ? "" : "外した"].filter(Boolean);
  return parts.join("・");
}

function pitchClassOf(name: string): number {
  for (let pc = 0; pc < 12; pc += 1) if (noteNameFromPitchClass(pc) === name) return pc;
  return 0;
}

function formatBeats(beats: number): string {
  return Number.isInteger(beats) ? String(beats) : beats.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
