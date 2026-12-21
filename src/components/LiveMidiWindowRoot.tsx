import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { appCopy } from "../i18n";
import {
  LIVE_MIDI_SNAPSHOT_EVENT,
  sendLiveMidiCommand,
  type LiveMidiWindowSnapshot,
} from "../liveMidi/windowProtocol";
import { GlobalBpmProvider } from "./GlobalBpmProvider";
import { LiveMidiMiniMode } from "./LiveMidiMiniMode";
import { PreviewSoundProvider } from "./PreviewSoundProvider";
import { isBackgroundKeyBlocked } from "./ui/backgroundKeys";
import { SelectMenuHost } from "./ui/SelectMenuHost";

export function LiveMidiWindowRoot() {
  const [snapshot, setSnapshot] = useState<LiveMidiWindowSnapshot>();

  useEffect(() => {
    let disposed = false;
    let unlistenSnapshot: (() => void) | undefined;
    let unlistenClose: (() => void) | undefined;

    void (async () => {
      const stopSnapshot = await listen<LiveMidiWindowSnapshot>(
        LIVE_MIDI_SNAPSHOT_EVENT,
        (event) => {
          if (!disposed) setSnapshot(event.payload);
        },
      );
      if (disposed) {
        stopSnapshot();
        return;
      }
      unlistenSnapshot = stopSnapshot;

      const stopClose = await getCurrentWindow().onCloseRequested((event) => {
        event.preventDefault();
        void sendLiveMidiCommand({ type: "close" });
      });
      if (disposed) {
        stopClose();
        return;
      }
      unlistenClose = stopClose;
      await sendLiveMidiCommand({ type: "ready" });
    })();

    return () => {
      disposed = true;
      unlistenSnapshot?.();
      unlistenClose?.();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // V411-02 §1-3: the machine menu takes Escape first (it stops the event); never close the window with it.
      if (event.key !== "Escape" || event.defaultPrevented || isBackgroundKeyBlocked(event)) return;
      event.preventDefault();
      void sendLiveMidiCommand({ type: "close" });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // V411-02 §1-3: the 使う機器 list is the app's own dark menu (as in the main window), not the OS dropdown.
  const selectMenuHost = <SelectMenuHost />;

  if (!snapshot) {
    return (
      <main className="lv-live-mini flex h-screen items-center justify-center text-sm text-[var(--lv-text-secondary)]" role="status">
        Live MIDIを準備しています…
        {selectMenuHost}
      </main>
    );
  }

  // V432-1 U9: the ▶ of the played chords uses the saved common BPM and the app's sound in this window too.
  return (
    <GlobalBpmProvider>
    <PreviewSoundProvider>
      <LiveMidiMiniMode
        copy={appCopy.ja.liveMidi}
        snapshot={snapshot}
        showDegrees={snapshot.showRomanNumerals === true}
        onShowMain={() => { void sendLiveMidiCommand({ type: "show-main" }); }}
        onRefreshDevices={() => { void sendLiveMidiCommand({ type: "refresh-devices" }); }}
        onSelectDevice={(backendId) => { void sendLiveMidiCommand({ type: "select-device", backendId }); }}
        onSave={() => { void sendLiveMidiCommand({ type: "close" }); }}
        onClearHistory={() => { void sendLiveMidiCommand({ type: "clear-history" }); }}
        onRemoveHistoryEntry={(id) => { void sendLiveMidiCommand({ type: "remove-history-entry", id }); }}
      />
      {selectMenuHost}
    </PreviewSoundProvider>
    </GlobalBpmProvider>
  );
}
