import type { PlaybackRequest } from "../../audio/playbackController";
import type { PreviewSound } from "../../audio/chordPreview";
import { parseChordLabel } from "../../domain/chords";
import { cellKey, KEY_NAMES, withCells, type MasterStore } from "../../domain/master251/model";
import { masterRouteKeys, type Master251Prefs } from "../../domain/master251/loopPrefs";
import { masterProgressForRange, selectedMasterRange, targetForMasterRange } from "../../domain/master251/register";
import { isMasterCellLearned } from "../../domain/master251/scheduler";
import { MASTER251_CHORD_BEATS } from "../chord-dojo/master251Transport";
import type { DojoRecentEntry } from "../chord-dojo/dojoRecent";

export interface HomeMasterResume {
  readonly learned: number;
  readonly keyName: string;
  readonly makePreview: (sound: PreviewSound) => PlaybackRequest;
}

/** Read the same Form/register bank as the stage; preview one real ii–V–I without starting or grading a lesson. */
export function homeMasterResume(recent: DojoRecentEntry, stored: MasterStore | undefined, prefs: Master251Prefs): HomeMasterResume | undefined {
  const choice = recent.kind === "master" ? recent.master : undefined;
  if (!choice) return undefined;
  const range = "range" in choice ? choice.range : selectedMasterRange(stored);
  const progress = masterProgressForRange(withCells(stored), range);
  const key = recent.key !== undefined && recent.key >= 0 && recent.key < 12
    ? recent.key
    : masterRouteKeys("routeId" in choice ? choice.routeId : prefs.routeId, {
      progress,
      key: progress.session ? Number(progress.session.cell.slice(2)) : 0,
    })[0] ?? 0;
  const cell = cellKey(choice.form, key);
  const plan = targetForMasterRange(cell, range);
  const explicitMidiNotesByEventId: Record<string, readonly number[]> = {};
  let beat = 0;
  const timeline = plan.chords.map((target, i) => {
    const chord = parseChordLabel(target.symbol);
    if (!chord) throw new Error("2-5-1 Master のお手本を読み込めませんでした。");
    const eventId = `home-master:${cell}:${i}`;
    explicitMidiNotesByEventId[eventId] = target.notes;
    const durationBeats = MASTER251_CHORD_BEATS[i]!;
    const event = { eventId, chord: { ...chord, label: target.symbol }, bar: Math.floor(beat / 4) + 1,
      beat: beat % 4 + 1, durationBeats, confidence: 1, alternatives: [], warnings: [] };
    beat += durationBeats;
    return event;
  });
  return {
    learned: Object.values(progress.cells).filter(item => item.form === choice.form && isMasterCellLearned(item)).length,
    keyName: KEY_NAMES[plan.key],
    makePreview: sound => ({ type: "timeline", timeline, bpm: prefs.bpm, sound, beatsPerBar: 4, explicitMidiNotesByEventId }),
  };
}
