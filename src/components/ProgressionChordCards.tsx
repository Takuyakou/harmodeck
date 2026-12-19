import { displayChordLabel, displayDegreeLabel } from "../ui/chordText";

/** One chord card's facts; the labels are the app's spellings. */
export interface ProgressionChordCard {
  readonly key: string;
  readonly label: string;
  /** The degree to show above the name; omitted keeps the empty degree line. */
  readonly degree?: string;
  /** T / SD / SDm / D — drives the card's --lv-fn-* line and degree colour. */
  readonly fn?: string;
  readonly current?: boolean;
  readonly disabled?: boolean;
}

/**
 * P26 C9n: the progression's chord cards. The Vault's right pane and Voicing Loop's preview use this one part,
 * so the face, the four-column grid, the 146px fade and the --lv-fn-* colours cannot drift apart.
 * styles/progression-chords.css owns the look.
 */
export function ProgressionChordCards({
  cards, onAudition, ariaLabel, testId, cardTestId,
}: {
  readonly cards: readonly ProgressionChordCard[];
  readonly onAudition?: (index: number) => void;
  readonly ariaLabel: (label: string) => string;
  readonly testId?: string;
  readonly cardTestId?: string;
}) {
  return (
    <div className="lv-progression-chords" data-testid={testId}>
      {cards.map((card, index) => (
        <button
          key={card.key}
          type="button"
          className="lv-progression-chord"
          data-fn={card.fn || undefined}
          data-current={card.current || undefined}
          data-testid={cardTestId}
          aria-label={ariaLabel([card.degree && displayDegreeLabel(card.degree), displayChordLabel(card.label)].filter(Boolean).join(" "))}
          disabled={card.disabled}
          onClick={() => onAudition?.(index)}
        >
          {card.degree ? <small>{displayDegreeLabel(card.degree)}</small> : <small aria-hidden="true">&nbsp;</small>}{" "}
          <b>{displayChordLabel(card.label)}</b>
        </button>
      ))}
    </div>
  );
}
