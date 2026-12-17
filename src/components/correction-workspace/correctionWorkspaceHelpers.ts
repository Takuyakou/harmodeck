import type { CorrectionCard, CorrectionModel } from "../../domain/correction/correctionModel";
import { positionLabel, sameNotesGroups } from "../../domain/correction/cardEdits";
import type { EditableChordSlot } from "../../domain/progressionEditing";
import type { ChordTimelineItem } from "../../domain/types";
import type { SaveRange } from "../../domain/correction/saveCandidate";
import { songClicks, songPlaybackNotes } from "../../domain/correction/songPlayback";
import { usedNotes } from "../../domain/progressionWorkspace/progressionWorkspace";

export function runsDescription(model: CorrectionModel): string {
  const groups = sameNotesGroups(model);
  const byId = new Map(model.cards.map((card) => [card.id, card]));
  const places = groups.map((group) => {
    const first = byId.get(group[0]!)!;
    return `${positionLabel(first.start, model.context.meter)} ${first.name.label} ×${group.length}`;
  });
  const listed = places.slice(0, 12).join("、");
  return `同じ音が続く所を ${groups.length} か所つなぎます：${listed}${places.length > 12 ? ` ほか ${places.length - 12} か所` : ""}。名前が同じでも音が違う所はつなぎません。`;
}

export function slotFor(card: CorrectionCard, timeline: readonly ChordTimelineItem[]): EditableChordSlot {
  const item = timeline[card.timelineIndex];
  return {
    id: card.id,
    position: { bar: card.bar, beat: card.beat, durationBeats: card.duration },
    originalChord: item?.chord ?? card.name,
    currentChord: card.name,
    alternatives: item?.alternatives ?? [],
    warnings: [],
    edited: card.nameSource !== "auto",
  };
}

export function pct(value: number, total: number): string {
  return `${(Math.max(0, value) / Math.max(1, total)) * 100}%`;
}

export function verticalScroller(from: HTMLElement): Element {
  for (let element = from.parentElement; element; element = element.parentElement) {
    const overflow = getComputedStyle(element).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && element.scrollHeight > element.clientHeight) return element;
  }
  return document.scrollingElement ?? document.documentElement;
}

export function isPressable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("button, a[href], summary, [role='button'], [role='menuitem']"));
}

const NOT_TEXT_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

/** Where keys type text or pick an option (P10.1 §5: a checkbox is not one). */
export function isEditable(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  if (!element) return false;
  if (element.isContentEditable || element.tagName === "TEXTAREA" || element.tagName === "SELECT") return true;
  return element instanceof HTMLInputElement && !NOT_TEXT_INPUTS.has(element.type);
}

export function inDialog(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("[role='dialog'], [aria-modal='true'], [data-quick-chord-editor]"));
}

// V431-C: each chord sounds up to the next one's head (it was let go at 90%, so the electric piano died away first).
export function progressionSongNotes(model: CorrectionModel, from: number, bpm: number, clicks: boolean, range?: SaveRange) {
  const end = range ? Math.min(range.endBar * model.context.meter, model.totalBeats) : model.totalBeats;
  return [...model.cards.flatMap(card => {
    const start = Math.max(from,card.start); const stop = Math.min(end,card.start+card.duration);
    return stop <= start || card.name.label === "N.C." ? [] : usedNotes(model,card.id).map(pitch=>({pitch,startBeat:start-from,durationBeats:stop-start,velocity:89}));
  }), ...(clicks ? songClicks(from,end,model.context.meter) : [])];
}

/** P23-16 W1: the capture song; with ↻ ループ on, only up to the end of the save range (then it starts over). */
export function captureSongNotes(model: CorrectionModel, timeline: readonly ChordTimelineItem[], from: number, bpm: number, clicks: boolean, range?: SaveRange) {
  const notes = songPlaybackNotes(model, timeline, from, bpm, clicks);
  if (!range) return notes;
  const end = Math.min(range.endBar * model.context.meter, model.totalBeats) - from;
  return notes.filter((note) => note.startBeat < end - 1e-6).map((note) => ({ ...note, durationBeats: Math.min(note.durationBeats, end - note.startBeat) }));
}
