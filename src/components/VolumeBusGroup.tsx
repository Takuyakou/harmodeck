import { Piano, Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { MasterVolumeKnob } from "./MasterVolumeKnob";

export type VolumeBus = "app" | "midi";

/**
 * V433 FIX1 §4: one header group for one sound bus — a mute icon button on the left, the knob, and (for the app's
 * sound only) the existing level meter. The two groups share the frame and the 30px height the single group had.
 *
 * The icons are the mute buttons, not decoration: pressing one mutes or unmutes that bus, but keeps its knob value.
 * 「アプリの音」 shows `Volume2`/`VolumeX`; 「MIDI 鍵盤の音」 shows the piano with one diagonal line while muted.
 */
export function VolumeBusGroup({ bus, value, muted, onChange, onToggleMute, meter }: {
  bus: VolumeBus;
  value: number;
  muted: boolean;
  onChange: (value: number) => void;
  onToggleMute: () => void;
  meter?: ReactNode;
}) {
  const name = bus === "app" ? "アプリの音" : "MIDI 鍵盤の音";
  return (
    <div
      className="lv-volume-group"
      data-bus={bus}
      data-muted={muted || undefined}
      role="group"
      aria-label={name}
    >
      <button
        type="button"
        className="lv-volume-mute lv-tip-host"
        aria-label={`${name}を消す`}
        aria-pressed={muted}
        data-testid={bus === "app" ? "app-volume-mute" : "global-midi-mute"}
        data-muted={muted || undefined}
        data-volume-mute={bus}
        onClick={onToggleMute}
      >
        {bus === "app"
          ? muted
            ? <VolumeX aria-hidden="true" size={16} />
            : <Volume2 aria-hidden="true" size={16} />
          : <Piano aria-hidden="true" size={16} />}
        {bus === "midi" && muted ? <span className="lv-volume-mute-slash" aria-hidden="true" /> : null}
        <span
          className="lv-tip lv-tip-bottom lv-tip-knob"
          aria-hidden="true"
          data-tip={`${name}を${muted ? "出す" : "消す"}`}
          data-volume-mute-tooltip={bus}
        />
      </button>
      <MasterVolumeKnob
        value={value}
        onChange={onChange}
        label={`${name}の音量`}
        tipLabel={name}
        bus={bus}
      />
      {meter}
    </div>
  );
}
