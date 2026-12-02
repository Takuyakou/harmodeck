import { Volume2, VolumeX } from "lucide-react";
import { toggleMidiMonitorMuted, useMidiMonitorMute } from "../audio/midiMonitorMutePreference";
import { Button } from "./ui";

/**
 * V401-01: 「MIDI 鍵盤の同期音」 — the app's own piano for the notes played on a MIDI keyboard. Off keeps every other
 * sound (正解音・お手本音・プレビュー音・メトロノーム・ベース音) for a player who listens to an external sound source.
 * V401-01-fix-1: the explanation is the header's own tip under the button (the knob's `.lv-volume-knob-tip` look),
 * not the browser's `title`, so it appears at once on hover and on keyboard focus.
 */
export function GlobalMidiMonitorMuteButton() {
  const muted = useMidiMonitorMute();
  const label = muted
    ? "MIDI 鍵盤の音をミュート中（クリックで鳴らす）"
    : "MIDI 鍵盤の同期音：ON（クリックでミュート）";
  return (
    <Button
      variant="state"
      aria-label={label}
      aria-pressed={muted}
      data-testid="global-midi-mute"
      data-muted={muted || undefined}
      className="h-10 min-h-10 w-10 shrink-0 !px-0 lv-global-midi-mute lv-tip-host !h-[30px] !min-h-[30px] !w-[34px]"
      onClick={() => {
        toggleMidiMonitorMuted();
      }}
    >
      {muted ? <VolumeX aria-hidden="true" size={16} /> : <Volume2 aria-hidden="true" size={16} />}
      <span
        className="lv-tip lv-tip-bottom"
        aria-hidden="true"
        data-tip={muted ? "MIDI演奏の音を出す" : "MIDI演奏の音を出さない"}
        data-midi-mute-tooltip
      />
    </Button>
  );
}
