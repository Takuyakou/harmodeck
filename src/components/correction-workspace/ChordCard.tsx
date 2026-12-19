import type { CSSProperties, HTMLAttributes, KeyboardEvent, MouseEvent } from "react";
import type { CorrectionCard } from "../../domain/correction/correctionModel";
import { displayChordLabel } from "../../ui/chordText";
import type { CardHarmony } from "./cardHarmony";
import { cardLabel, cardSize, measureCardText } from "./workspaceGeometry";

/**
 * P23-13: one chord card of the correction workspace and the progression page (`.lv-cw-card`), taken out of
 * `CorrectionWorkspace.tsx` unchanged. It holds no state: the workspace decides everything and passes it in.
 *
 * The card's size class (`data-size`: none = full, `narrow`, `tiny`, `bare`) and the drawn name come from its
 * width in pixels — `cardSize` and `cardLabel` in `workspaceGeometry.ts` (full ≥ 72px, narrow ≥ 40px, tiny ≥ 14px).
 *
 * P23-14: the degree and the role colour sit at the start of the lower row. The colour is on the degree text and
 * a small dot only — never on the card's border (the yellow border means 「要確認」 and the range start).
 * Full: dot + degree. Narrow: the dot only. Tiny and bare: nothing (the CSS hides it).
 */
export interface ChordCardProps {
  card: CorrectionCard;
  /** The timeline's scale; the card's left and width follow its beats. */
  pxPerBeat: number;
  /** Beats in a bar: a card exactly one bar long does not say 「4拍」. */
  meter: number;
  /** The selected card (`aria-pressed`). */
  selected: boolean;
  presentation?: "roomy";
  /** The progression page's workspace (`data-chord-card`). */
  progression: boolean;
  /** On the progression page: 「変更」 or 「追加」 when this card differs from the saved progression. */
  change?: "変更" | "追加";
  /** P23-14: the card's degree and role in the key. Left out when the key is unknown. */
  harmony?: CardHarmony | undefined;
  /** P23-14: false hides the degree text (the setting 「度数を表示」 is off); the dot stays. Default true. */
  showDegree?: boolean;
  /** The save range marks. */
  outOfRange: boolean;
  inRange: boolean;
  startCue: boolean;
  onPointerEnter: () => void;
  onContextMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onDoubleClick: () => void;
  reorder?: Pick<HTMLAttributes<HTMLButtonElement>, "onDragStart" | "onDragEnd" | "onDragOver" | "onDragLeave" | "onDrop"> & { dropTarget: boolean };
}

export function ChordCard({
  card, pxPerBeat, meter, selected, presentation, progression, change, harmony, showDegree = true, outOfRange, inRange, startCue,
  onPointerEnter, onContextMenu, onKeyDown, onClick, onDoubleClick, reorder,
}: ChordCardProps) {
  const width = card.duration * pxPerBeat - 2;
  const size = cardSize(width);
  // 6px of spare beyond the frame and the padding: the canvas measure can sit a few pixels under the drawn width
  // (the ♭ / ♯ glyphs come from another face), so a name only stays at 16px when it clearly fits.
  const label = cardLabel(card.name.label, width, undefined, 6, Boolean(progression));
  const room = presentation === "roomy" && width >= 105;
  const face = displayChordLabel(card.name.label);
  // Paper capture can use a second line without changing its time scale or magnifying the cards.
  const completeCaptureFace = !progression && width >= 39 && displayChordLabel(label.text) !== face;
  const faceSize = room && label.text === card.name.label
    ? [42, 32, 24].find(size => (measureCardText(face, size) ?? face.length * size * .68) + 24 <= width)
    : undefined;

  const paperFaceSize = progression && width >= 66 && label.text === card.name.label
    ? [42, 34, 30, 26, 24, 22, 18].find(size => (measureCardText(face, size) ?? face.length * size * .68) + 18 <= width)
    : undefined;

  const review = card.reviewReasons.length > 0;
  const degree = showDegree && harmony?.degree;
  const duration = Math.abs(card.duration - meter) > 1e-6 ? `${formatBeats(card.duration)}拍` : "";
  const attacks = card.attacks > 1 ? `×${card.attacks}` : "";
  const details = [degree, duration, attacks, progression && change].filter(Boolean).join(" ");
  // Keep the full chord name available even when the narrow card abbreviates it.
  const visibleName = displayChordLabel(label.text);
  const accessibleName = [
    `${card.bar}小節${card.beat}拍`, details, visibleName !== face && visibleName, face,
  ].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className="lv-cw-card"
      data-size={size === "full" ? undefined : size}
      data-roomy={room || undefined}
      data-complete-capture-face={completeCaptureFace || undefined}
      data-fn={harmony?.role || undefined}
      data-review={review || undefined}
      data-edited={card.edited || undefined}
      data-name-unreadable={card.nameUnreadable || undefined}
      data-testid="correction-card"
      data-chord-card={progression ? true : undefined}
      aria-pressed={selected}
      aria-label={`${accessibleName}${review ? "（要確認）" : ""}`}
      style={{ left: card.start * pxPerBeat + 1, width: Math.max(2, width), "--lv-cw-card-face": faceSize ? `${faceSize}px` : undefined, "--lv-cw-paper-face": paperFaceSize ? `${paperFaceSize}px` : undefined } as CSSProperties}
      data-card-id={card.id}
      data-out-of-range={outOfRange || undefined}
      data-in-range={inRange || undefined}
      data-start-cue={startCue || undefined}
      onPointerEnter={onPointerEnter}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      draggable={reorder ? true : undefined}
      data-reorder-target={reorder?.dropTarget || undefined}
      onDragStart={reorder?.onDragStart}
      onDragEnd={reorder?.onDragEnd}
      onDragOver={reorder?.onDragOver}
      onDragLeave={reorder?.onDragLeave}
      onDrop={reorder?.onDrop}
    >
      <span className="lv-cw-card-sub">
        {review ? <span className="lv-cw-flag" aria-hidden="true" /> : null}
        {harmony ? (
          <span className="lv-cw-harmony" data-fn={harmony.role || undefined} data-testid="correction-card-harmony">
            {harmony.role ? <i className="lv-cw-harmony-dot" aria-hidden="true" /> : null}
            {degree ? <span className="lv-cw-harmony-degree">{degree}</span> : null}
          </span>
        ) : null}
        {/* P10.2 §1.1: a card exactly one bar long does not say 「4拍」. */}
        {degree && duration ? " " : null}
        {duration ? <span>{duration}</span> : null}
        {(degree || duration) && attacks ? " " : null}
        {attacks ? <span className="lv-cw-x">{attacks}</span> : null}
        {progression && change && (degree || duration || attacks) ? " " : null}
        {progression && change ? <span className="lv-cw-change">{change}</span> : null}
      </span>{" "}
      <span className="lv-cw-card-name" data-full-name={card.name.label} data-small={label.small}>{visibleName}</span>
      {completeCaptureFace ? <span className="lv-cw-card-name-complete" aria-hidden="true">{face}</span> : null}
    </button>
  );
}

function formatBeats(beats: number): string {
  return Number.isInteger(beats) ? String(beats) : beats.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
