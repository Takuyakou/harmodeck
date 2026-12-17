import { parseTextChordLabel } from "../chords";
import { unchanged, type EditResult } from "../correction/edits";
import type { CorrectionCard, CorrectionModel, CorrectionNote } from "../correction/correctionModel";
import { voiceTextChordForAudition } from "../textChordTones";
import type { ChordSymbol, SavedProgressionBlock } from "../types";

const EPSILON = 1e-6;
const MIN_BEATS = 1; // Saved-progression boundaries use the same one-beat minimum.
const MAX_INSERT_BEATS = 8;
const AMBIGUOUS = "カードの隙間・重なり・またぎ音があるため、拍を変えずにこの操作はできません。";
const near = (a: number, b: number) => Math.abs(a - b) < EPSILON;
const end = (card: CorrectionCard) => card.start + card.duration;

// Asset/range references and written timing remain provenance, not editable time.
const hasFixedSource = (base: SavedProgressionBlock) => Boolean(base.sourceAssetId || base.sourceFingerprint
  || base.sourceFileName || base.sourceBassline || base.textSource || base.sourceStartBeat !== undefined || base.sourceEndBeat !== undefined);

export function progressionInsertionLimit(base: SavedProgressionBlock, card: CorrectionCard): number {
  return hasFixedSource(base) ? Math.max(0, Math.min(MAX_INSERT_BEATS, Math.floor((card.duration - MIN_BEATS + EPSILON) * 4) / 4)) : MAX_INSERT_BEATS;
}

export function progressionInsertionKeepsLength(base: SavedProgressionBlock): boolean {
  return hasFixedSource(base);
}

function positioned(card: CorrectionCard, start: number, duration: number, meter: number): CorrectionCard {
  const bar = Math.floor(start / meter) + 1;
  return { ...card, start, duration, bar, beat: start - (bar - 1) * meter + 1, edited: true };
}

function assumesContiguousTimeline(model: CorrectionModel) {
  const { meter } = model.context;
  if (!model.context.savedProgression || !Number.isFinite(meter) || meter <= 0 || !Number.isFinite(model.totalBeats)) return false;
  return new Set(model.cards.map(card => card.id)).size === model.cards.length &&
    model.cards.every((card, i) => Number.isInteger(card.bar) && card.bar >= 1 && card.beat >= 1 && card.beat < meter + 1 &&
      Number.isFinite(card.duration) && card.duration > EPSILON && card.start >= 0 &&
      near(card.start, (card.bar - 1) * meter + card.beat - 1) &&
      (i === 0 || near(end(model.cards[i - 1]!), card.start)) && end(card) <= model.totalBeats + EPSILON);
}

/**
 * The saved editor's source refs are synthesized by progressionToWorkspace from stored chord voicings.
 * Original MIDI/text stays in the saved block, untouched. Never move a shared/tied source ref or clip a
 * partial note whose timing does not move with the chord. The text practice projection cannot retain
 * interior raw reattacks after moving a card, so require an unambiguous single onset in affected cards.
 */
function timedCards(base: SavedProgressionBlock, model: CorrectionModel, affected: readonly CorrectionCard[]) {
  const byCard = new Map(affected.map(card => [card.id, card]));
  const sourceOwners = new Map<string, Set<string>>();
  const originalRefs = new Map(model.context.sourceNotes.map(source => [source.id, source]));
  const sourceCards = new Map<string, CorrectionCard>();
  for (const note of model.notes) {
    if (note.sourceNoteId !== null) {
      const owners = sourceOwners.get(note.sourceNoteId) ?? new Set<string>();
      owners.add(note.cardId);
      sourceOwners.set(note.sourceNoteId, owners);
    }
    const card = byCard.get(note.cardId);
    if (!card) continue;
    if (note.continuesFromBefore || !Number.isFinite(note.start) || !Number.isFinite(note.duration) ||
        note.duration <= EPSILON || note.start < card.start - EPSILON || note.start + note.duration > end(card) + EPSILON) return undefined;
    if (note.sourceNoteId !== null) {
      const source = originalRefs.get(note.sourceNoteId);
      if (!source || !Number.isFinite(source.start) || !Number.isFinite(source.end) ||
          source.start < card.start - EPSILON || source.end > end(card) + EPSILON) return undefined;
      sourceCards.set(note.sourceNoteId, card);
    }
  }
  if ([...sourceCards.keys()].some(id => sourceOwners.get(id)?.size !== 1)) return undefined;
  const interiorAttacks = base.textSource?.harmonicSpans.flatMap(span => span.attacks.map(attack => attack.beat)) ?? [];
  if (interiorAttacks.some(beat => affected.some(card => beat > card.start + EPSILON && beat < end(card) - EPSILON))) return undefined;
  return { byCard, sourceCards };
}

function placeNotes(model: CorrectionModel, timing: NonNullable<ReturnType<typeof timedCards>>, nextCards: ReadonlyMap<string, CorrectionCard>) {
  const move = (old: CorrectionCard, start: number, stop: number): [number, number] => {
    const next = nextCards.get(old.id)!;
    const delta = next.start - old.start;
    const newStop = near(start, old.start) && near(stop, end(old)) ? end(next) : stop + delta;
    return [start + delta, newStop];
  };
  return {
    notes: model.notes.map(note => {
      const old = timing.byCard.get(note.cardId);
      if (!old) return note;
      const [start, stop] = move(old, note.start, note.start + note.duration);
      return { ...note, start, duration: stop - start };
    }),
    context: { ...model.context, sourceNotes: model.context.sourceNotes.map(source => {
      const old = timing.sourceCards.get(source.id);
      if (!old) return source;
      const [start, stop] = move(old, source.start, source.end);
      return { ...source, start, end: stop };
    }) },
  };
}

/** Inserts after the selected chord. On a source-linked progression the inserted beats
 * are taken from that chord's tail, so every other onset and the source window stay put. */
export function insertProgressionChord(base: SavedProgressionBlock, model: CorrectionModel, afterId: string, label: string, beats: number): EditResult {
  const index = model.cards.findIndex(card => card.id === afterId);
  if (index < 0) return unchanged(model, "追加先のカードを選び直してください。");
  if (!assumesContiguousTimeline(model)) return unchanged(model, AMBIGUOUS);
  const anchor = model.cards[index]!;
  const fixed = hasFixedSource(base);
  if (!Number.isFinite(beats) || beats < MIN_BEATS || beats > progressionInsertionLimit(base, anchor) || !near(beats * 4, Math.round(beats * 4))) {
    return unchanged(model, fixed ? "元の範囲を保てる長さを選んでください。" : "1〜8拍の範囲で、¼拍単位の長さを選んでください。");
  }
  const name: ChordSymbol | null = label.trim().toUpperCase() === "N.C."
    ? { root: 0, quality: "maj", tensions: [], label: "N.C." }
    : parseTextChordLabel(label);
  if (!name) return unchanged(model, "コード名を確認してください（例：Dm9、Cmaj7/E）。");
  const pitches = name.label === "N.C." ? [] : [...new Set(voiceTextChordForAudition(name))];
  if (name.label !== "N.C." && (pitches.length < 2 || pitches.length > 10)) return unchanged(model, "このコードの音を作れませんでした。別のコード名を入力してください。");

  const affected = fixed ? [anchor] : model.cards.slice(index + 1);
  const timing = timedCards(base, model, affected);
  if (!timing) return unchanged(model, AMBIGUOUS);
  const at = end(anchor) - (fixed ? beats : 0);
  if (fixed) {
    const clipsPartial = (start: number, stop: number) => stop > at + EPSILON && !(near(start, anchor.start) && near(stop, end(anchor)));
    if (model.notes.some(note => note.cardId === anchor.id && clipsPartial(note.start, note.start + note.duration)) ||
        model.context.sourceNotes.some(ref => timing.sourceCards.has(ref.id) && clipsPartial(ref.start, ref.end))) return unchanged(model, AMBIGUOUS);
  }
  let seq = model.seq + 1;
  while (model.cards.some(card => card.id === `saved-insert-${seq}`)) seq++;
  const id = `saved-insert-${seq}`;
  const meter = model.context.meter;
  const added = positioned({ ...anchor, id, name, nameSource: "typed", timelineIndex: -1, alternatives: [], reviewReasons: [],
    reviewed: true, attacks: 1, nameUnreadable: undefined, suggestedName: undefined, noteWarning: undefined }, at, beats, meter);
  const old = model.cards.slice(0, index + 1);
  const tail = model.cards.slice(index + 1);
  if (fixed) old[index] = positioned(anchor, anchor.start, anchor.duration - beats, meter);
  const later = fixed ? tail : tail.map(card => positioned(card, card.start + beats, card.duration, meter));
  const cards = [...old, added, ...later];
  const relocated = placeNotes(model, timing, new Map(cards.map(card => [card.id, card])));
  const newNotes: CorrectionNote[] = pitches.map((pitch, i) => ({
    id: `${id}-note-${i}`, sourceNoteId: null, provenance: "MANUAL_ADDED", cardId: id,
    pitch, start: at, duration: beats, used: true, continuesFromBefore: false, roleHint: i === 0 ? "bass" : "harmony",
  }));
  const pitchRange = {
    low: Math.max(0, Math.min(model.pitchRange.low, ...pitches.map(pitch => pitch - 3))),
    high: Math.min(127, Math.max(model.pitchRange.high, ...pitches.map(pitch => pitch + 3))),
  };
  return { changed: true, kind: "split", label: `${name.label} を追加`, model: { ...model, ...relocated, seq, cards,
    notes: [...relocated.notes, ...newNotes], pitchRange, totalBeats: model.totalBeats + (fixed ? 0 : beats) } };
}

/** DnD and keyboard step movement share this operation. The moved card takes the target's
 * former ordinal index, with every duration, relative note onset and event identity retained. */
export function reorderProgressionChords(base: SavedProgressionBlock, model: CorrectionModel, id: string, targetId: string): EditResult {
  const source = model.cards.findIndex(card => card.id === id);
  const target = model.cards.findIndex(card => card.id === targetId);
  if (source < 0 || target < 0 || source === target) return unchanged(model);
  if (!assumesContiguousTimeline(model)) return unchanged(model, AMBIGUOUS);
  const first = Math.min(source, target);
  const last = Math.max(source, target);
  const timing = timedCards(base, model, model.cards.slice(first, last + 1));
  if (!timing) return unchanged(model, AMBIGUOUS);
  const cards = model.cards.slice();
  cards.splice(target, 0, cards.splice(source, 1)[0]!);
  let cursor = model.cards[first]!.start;
  for (let i = first; i <= last; i++) {
    const card = cards[i]!;
    cards[i] = positioned(card, cursor, card.duration, model.context.meter);
    cursor += card.duration;
  }
  const relocated = placeNotes(model, timing, new Map(cards.slice(first, last + 1).map(card => [card.id, card])));
  return { changed: true, kind: "reorder", label: `${model.cards[source]!.name.label} を並べ替え`, model: { ...model, ...relocated, cards } };
}
