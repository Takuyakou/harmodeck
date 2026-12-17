import { useId, useRef } from "react";
import { Play, Square } from "lucide-react";
import type { ChordSymbol } from "../../domain/types";
import { noteLabel, type CorrectionCard } from "../../domain/correction/correctionModel";
import { displayChordLabel } from "../../ui/chordText";
import { Modal } from "../Modal";

/** Audition is separate from adopting the label; the list never substitutes for the imported MIDI. */
export function CorrectionCandidateDialog({ card, choices, playing, onPreview, onApply, onClose }: {
  card: CorrectionCard;
  choices: readonly { chord: ChordSymbol; notes: readonly number[] }[];
  playing: (chord: ChordSymbol) => boolean;
  onPreview: (chord: ChordSymbol, notes: readonly number[]) => void;
  onApply: (chord: ChordSymbol) => void;
  onClose: () => void;
}) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Modal onClose={onClose} ariaLabelledBy={id} initialFocusRef={cancel}
      panelClassName="lv-cw-candidate-dialog" layerClassName="lv-cw-candidate-layer">
      <h2 id={id}>コードの候補</h2>
      <p>{card.bar}小節{card.beat}拍{"\u3000"}今の名前：<strong>{displayChordLabel(card.name.label)}</strong></p>
      <p>候補の音を試聴できます。反映するとコード名だけが変わり、取り込んだ音はそのままです。</p>
      <ul className="lv-cw-candidate-list" data-testid="correction-candidate-list">
        {choices.map(({ chord, notes }) => {
          const label = displayChordLabel(chord.label);
          const active = playing(chord);
          return (
            <li key={chord.label} className="lv-cw-candidate-row" data-candidate={chord.label}>
              <strong>{label}</strong>
              <span className="lv-cw-candidate-notes">{notes.length ? notes.map(noteLabel).join("　") : "試聴できる音がありません"}</span>
              <button type="button" className="lv-cw-btn" aria-label={`${label} の${active ? "試聴を停止" : "試聴"}`}
                data-testid="correction-candidate-preview" aria-pressed={active} disabled={notes.length === 0}
                onClick={() => onPreview(chord, notes)}>
                {active ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {active ? "停止" : "試聴"}
              </button>
              <button type="button" className="lv-cw-btn" data-kind="accent" aria-label={`${label} を反映`}
                data-testid="correction-candidate-apply" onClick={() => onApply(chord)}>
                反映
              </button>
            </li>
          );
        })}
      </ul>
      <div className="lv-cw-structure-actions">
        <button type="button" className="lv-cw-btn" onClick={onClose} ref={cancel}>やめる</button>
      </div>
    </Modal>
  );
}
