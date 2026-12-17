import type { PlaybackController } from "../audio/playbackController";
import type { ProgressionMidiControlActions } from "../components/ProgressionMidiControl";
import type { ToastFn } from "../components/notifications";
import type { MidiSongData } from "../domain/midi/types";
import { ProgressionMidiExportError } from "../domain/midiExport";
import type { SavedProgressionBlock,SongIdea } from "../domain/types";
import { sourceBasslineNoteFacts } from "../domain/sourceBassline";
import type { VaultChordContextSnapshot } from "../features/bass-practice/domain";
import type { AppCopy } from "../i18n";
import type { VaultStoreState } from "../store/vaultStore";
export { ProgressionWorkspacePage as ProgressionDetailView } from "./ProgressionWorkspacePage";
export interface ProgressionDetailViewProps {
  idea: SongIdea;
  ideas?: readonly SongIdea[];
  block: SavedProgressionBlock;
  updateProgressionBlock: (
    ideaId: string,
    blockId: string,
    changes: Partial<SavedProgressionBlock>,
  ) => boolean | "pending";
  commitProgressionOverwrite: VaultStoreState["commitProgressionOverwrite"];
  duplicateProgressionBlock: (ideaId: string, blockId: string, draft?: SavedProgressionBlock) => string | undefined;
  openProgression: (ideaId: string, blockId: string) => void;
  openIdea: (ideaId: string) => void;
  openVault: () => void;
  requestDelete: (idea: SongIdea, block: SavedProgressionBlock) => void;
  openPractice?: (snapshot: VaultChordContextSnapshot) => void;
  openVoicingPractice?: (ideaId: string, blockId: string) => void;
  requestLeave?: (action: () => void) => void;
  onSaveReady?: (save: (() => Promise<boolean>) | undefined) => void;
  updateIdea?: (id: string,changes: Partial<SongIdea>) => boolean | "pending";
  requestIdeaDelete?: (idea: SongIdea) => void;
  openChordDojo?: (ideaId: string,blockId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  setToast: ToastFn;
  copy: AppCopy;
  controller?: PlaybackController;
  loadMidiSource?: (path: string) => Promise<MidiSongData>;
  midiExportEnabled?: boolean;
  midiExportActions?: ProgressionMidiControlActions;
}


export function SourceBasslineStatus({
  block,
  progressionEdited,
}: {
  block: SavedProgressionBlock;
  progressionEdited: boolean;
}) {
  const snapshot = block.sourceBassline;
  if (!snapshot) {
    return (
      <section className="border-b border-[var(--lv-border)] py-3 text-sm" data-testid="source-bassline-detail-status">
        <p className="font-semibold text-[var(--lv-text-secondary)]">
          {"元ベースライン: 未保存"}
        </p>
      </section>
    );
  }
  const bars = formatExactBars(snapshot.length);
  const relationship = "unavailable" as const;
  const noteFacts = sourceBasslineNoteFacts(snapshot.notes);
  const harmonyCopy = "保存時の和声比較は利用できません。";
  return (
    <section
      className="min-w-0 border-b border-[var(--lv-border)] py-3 text-sm"
      aria-labelledby="source-bassline-detail-title"
      data-testid="source-bassline-detail-status"
      data-harmony-relationship={relationship}
    >
      <h3 id="source-bassline-detail-title" className="font-semibold text-[var(--lv-text)]">
        {"元ベースライン: 保存済み"}
      </h3>
      <p className="mt-1 break-words text-[var(--lv-text-secondary)]">
        {`${snapshot.notes.length}音・${bars}小節・Deck書き出しに含まれます`}
      </p>
      <p className="mt-1 break-words text-xs text-[var(--lv-text-muted)]">
        {`${noteFacts.simultaneous ? "同時発音あり" : "同時発音なし"}・${noteFacts.overlap ? "重なりあり" : "重なりなし"}`}
      </p>
      <p className="mt-1 break-words text-xs text-[var(--lv-text-muted)]">
        {harmonyCopy}
      </p>
      {progressionEdited ? (
        <p className="mt-1 break-words text-xs text-amber-100" aria-live="polite">
          {"コード進行を編集中です。保存済みの元ベースラインは変更されません。"}
        </p>
      ) : null}
    </section>
  );
}

function formatExactBars(length: { numerator: number; denominator: number }): string {
  let numerator = BigInt(length.numerator);
  let denominator = BigInt(length.denominator) * 4n;
  const divisor = greatestCommonDivisor(numerator, denominator);
  numerator /= divisor;
  denominator /= divisor;
  return denominator === 1n ? numerator.toString() : `${numerator}/${denominator}`;
}

function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a === 0n ? 1n : a;
}
export function midiExportDisabledReason(
  error: unknown,
): string {
  if (error instanceof ProgressionMidiExportError) {
    const position = error.eventIndex === undefined
      ? ""
      : (`コード${error.eventIndex + 1}: `);
    return `${position}${"MIDIに書き出せない内容があります。"}`;
  }
  return "この進行はMIDIに書き出せません。";
}
