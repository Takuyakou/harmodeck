import type { MidiPreviewNote } from "../../audio/chordPreview";
import type { DojoChord } from "../../domain/chordDojo/builtins";
import type { OriginalCard } from "../../domain/chordDojo/originalPractice";

export interface DojoAuditionPlan {
  readonly notes: readonly MidiPreviewNote[];
  readonly cards: readonly { startBeat: number; durationBeats: number }[];
}

/** A built-in has harmonic durations but no recorded articulation. Hold its written targets at each duration. */
export function builtinAuditionPlan(chords: readonly DojoChord[]): DojoAuditionPlan {
  let beat = 0;
  const notes: MidiPreviewNote[] = [];
  const cards = chords.map(({ beats, notes: pitches }) => {
    const card = { startBeat: beat, durationBeats: beats };
    for (const pitch of pitches) notes.push({ pitch, ...card, velocity: 0.72 });
    beat += beats;
    return card;
  });
  return { cards, notes };
}

/** A recorded note can cross a card boundary. Let its original duration carry it, without reattacking the held note. */
export function originalAuditionPlan(originalCards: readonly OriginalCard[]): DojoAuditionPlan {
  return {
    cards: originalCards.map(({ startBeat, durationBeats }) => ({ startBeat, durationBeats })),
    notes: originalCards.flatMap(card => card.offsets.map(({ pitch, offsetBeats, durationBeats, velocity }) => ({
      pitch, startBeat: card.startBeat + offsetBeats, durationBeats, velocity,
    }))),
  };
}
