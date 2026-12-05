import { useRef, type ReactNode } from "react";
import { Presence } from "../motion/Presence";

/** V420-UI-3: what opens under a heading row folds in and out like a Vault folder (in 200ms, out 180ms). */
export function FoldDrawer({ open, children, testId }: { open: boolean; children: ReactNode; testId?: string }) {
  const last = useRef<ReactNode>(children);
  if (open) last.current = children;
  return (
    <Presence show={open} exitMs={180} animateInitial={false}>
      {(presence) => (
        <div className="lv-fold-drawer" data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd} data-testid={testId}>
          <div className="lv-fold-drawer-inner">{last.current}</div>
        </div>
      )}
    </Presence>
  );
}
