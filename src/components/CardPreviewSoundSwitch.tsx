import { useCardPreviewSound } from "./useCardPreviewSound";

/**
 * P26 R7: the one switch for card clicks / card selection. 32×18, mock `p26-vault-redesign-mock.html` `.lv-switch`.
 * It never plays a sound itself.
 */
export function CardPreviewSoundSwitch({ label = true }: { readonly label?: boolean }) {
  const [enabled, setEnabled] = useCardPreviewSound();
  return (
    <span className="lv-card-preview-sound" style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
      {label ? <span className="lv-card-preview-sound-label" style={{ fontSize: 11, color: "#a5b2c6" }}>{"押したら鳴らす"}</span> : null}
      <button type="button" role="switch" aria-checked={enabled} aria-label="押したら鳴らす"
        data-testid="card-preview-sound-toggle" title={enabled ? "カードを押した時・選んだ時に鳴らす" : "カードを押しても選んでも鳴らさない"}
        onClick={() => setEnabled(!enabled)}
        style={{
          position: "relative", width: 32, height: 18, flex: "none", padding: 0, borderRadius: 999,
          border: `1px solid ${enabled ? "#42d8c6" : "rgba(71,85,105,.7)"}`,
          background: enabled ? "#123b3a" : "#0d1522", cursor: "pointer", transition: "background 160ms, border-color 160ms",
        }}>
        <span aria-hidden="true" style={{
          position: "absolute", top: 2, left: 2, width: 12, height: 12, borderRadius: "50%",
          background: enabled ? "#42d8c6" : "#64748b", transform: enabled ? "translateX(14px)" : "none",
          transition: "transform 160ms, background 160ms",
        }} />
      </button>
    </span>
  );
}
