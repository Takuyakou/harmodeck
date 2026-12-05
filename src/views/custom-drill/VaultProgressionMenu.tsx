/** V420-CD-3: the Vault's progressions in a menu under the button (the same pop motion as the card menu). */
import { useEffect } from "react";
import { Presence } from "../../components/motion/Presence";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import { parseDrillKey } from "../../domain/customDrill/notes";

export interface VaultProgressionMenuProps {
  readonly open: boolean;
  readonly items: readonly DrillVaultProgression[];
  /** Shown instead of the rows when there is nothing to pick (the screen knows why). */
  readonly emptyText: string;
  readonly onPick: (progression: DrillVaultProgression) => void;
  readonly onClose: () => void;
}

export function VaultProgressionMenu({ open, items, emptyText, onPick, onClose }: VaultProgressionMenuProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest(".cd-vault-menu, [data-testid='cd-swap'], [data-testid='cd-use-vault']")) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return <Presence show={open} exitMs={120}>{(presence) => (
    <div className="cd-vault-menu lv-motion-pop" role="menu" aria-label="Vault の進行" data-testid="cd-vault-menu"
      data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd}>
      {items.length === 0
        ? <p className="hl-muted cd-vault-empty">{emptyText}</p>
        : items.map((item) => <button key={item.id} type="button" role="menuitem" data-testid="cd-vault-item"
          onClick={() => onPick(item)}>
          <span className="cd-vault-title">{item.title}</span>
          <small>{`${item.key ? (parseDrillKey(item.key)?.label ?? item.key) : "キー無し"} · ${item.timeSignature} · ${item.bars} 小節`}</small>
        </button>)}
    </div>
  )}</Presence>;
}
