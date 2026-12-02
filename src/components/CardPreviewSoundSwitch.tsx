import { Volume2 } from "lucide-react";
import { TransportButton } from "./TransportButton";
import { useCardPreviewSound } from "./useCardPreviewSound";

/**
 * P26 R7: the one switch for card clicks / card selection. V410-01: a toggle button in the same tone as
 * 「↻ ループ」 (teal border and a faint teal wash while on, a neutral border while off) instead of a small switch.
 * It never plays a sound itself.
 */
export function CardPreviewSoundSwitch({ label = true }: { readonly label?: boolean }) {
  const [enabled, setEnabled] = useCardPreviewSound();
  return (
    <TransportButton
      variant="loop"
      active={enabled}
      aria-pressed={enabled}
      aria-label={`押したら鳴らす ${enabled ? "ON" : "OFF"}`}
      data-testid="card-preview-sound-toggle"
      className="lv-card-preview-sound"
      onClick={() => setEnabled(!enabled)}
    >
      <Volume2 aria-hidden="true" size={16} />
      {label ? <span className="lv-card-preview-word"> 押したら鳴らす</span> : null}
    </TransportButton>
  );
}
