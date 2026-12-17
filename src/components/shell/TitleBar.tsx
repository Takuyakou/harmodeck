// P8.9-02 integrated title bar (36px). Mock: RHome.dc.html first strip.
// Empty areas carry data-tauri-drag-region: drag moves the window and a
// double click toggles maximize (Tauri handles both natively). Buttons and
// inputs are not drag regions.
import { useEffect, useState, type ReactNode } from "react";
import { CloseIcon, MaximizeIcon, MinimizeIcon, RestoreIcon } from "../icons";
import { canControlWindow, minimizeWindow, requestWindowClose, toggleMaximizeWindow, watchMaximized } from "./windowControls";

export function TitleBarBrand({ drag = false }: { drag?: boolean }) {
  return (
    <div className="lv-titlebar-brand" data-tauri-drag-region={drag || undefined}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor">
        <circle cx="10" cy="10" r="9" strokeWidth="1.5" />
        <circle cx="10" cy="10" r="3" strokeWidth="2.5" />
        <path d="M3.6 10A6.4 6.4 0 0 1 10 3.6M16.4 10A6.4 6.4 0 0 1 10 16.4" />
      </svg>
      <span>HarmoDeck</span>
    </div>
  );
}

export function TitleBar({ children }: { children?: ReactNode }) {
  const desktop = canControlWindow();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => watchMaximized(setMaximized), []);

  return (
    <header className="lv-titlebar" data-tauri-drag-region data-titlebar>
      <TitleBarBrand drag />
      {children ?? <div className="lv-titlebar-spacer" data-tauri-drag-region />}
      <div className="lv-titlebar-controls">
        <button type="button" className="lv-titlebar-button" aria-label="最小化" disabled={!desktop} onClick={() => void minimizeWindow()}><MinimizeIcon size={16} /></button>
        <button
          type="button"
          className="lv-titlebar-button lv-tip-host"
          aria-label={maximized ? "元に戻す" : "最大化"}
          disabled={!desktop}
          onClick={() => void toggleMaximizeWindow()}
          data-titlebar-maximize={maximized ? "restore" : "maximize"}
        >
          {maximized ? <RestoreIcon size={16} /> : <MaximizeIcon size={16} />}

        </button>
        <button
          type="button"
          className="lv-titlebar-button lv-titlebar-close lv-tip-host"
          aria-label="閉じる"
          disabled={!desktop}
          onClick={() => void requestWindowClose()}
          data-titlebar-close
        >
          <CloseIcon size={16} />

        </button>
      </div>
    </header>
  );
}