import { MetronomeIcon } from "./icons";
import { useMetronome } from "./MetronomeProvider";
import { HoverTip, IconButton } from "./ui";

/** P8.9-08: icon-only state button (purple while on); the name is in the hover chip. Shared metronome state. */
export function GlobalMetronomeButton() {
  const { enabled, toggle } = useMetronome();
  const label = "メトロノーム：" + (enabled ? "ON" : "OFF");
  return (
    <IconButton
      variant="state"
      label={label}
      title=""
      aria-pressed={enabled}
      data-testid="global-metronome"
      className="lv-global-metronome lv-tip-host !h-[30px] !min-h-[30px] !w-[34px]"
      onClick={toggle}
    >
      <MetronomeIcon size={17} />
      {/* V410-01: the shared hover chip, in the header's own line. */}
      <HoverTip>{`今日のループ・練習中にクリック音を再生します ${enabled ? "ON" : "OFF"}`}</HoverTip>
    </IconButton>
  );
}
