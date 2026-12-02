import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { PreviewSound } from "../../audio/chordPreview";
import { createTextTransport } from "../../audio/textTransport";
import type { PlaybackController } from "../../audio/playbackController";

export function useTextTransport(controller: PlaybackController, sound: PreviewSound, sourceId: string) {
  // P26 C12r: the text intake starts looping, and the choice survives a sound change (which rebuilds the transport).
  const loopRef = useRef(true);
  const transport = useMemo(() => {
    const next = createTextTransport(controller, { kind: "capture", id: sourceId }, sound);
    next.setLoop(loopRef.current);
    return next;
  }, [controller, sound, sourceId]);
  const state = useSyncExternalStore(transport.subscribe, transport.getState, transport.getState);
  useEffect(() => () => transport.dispose(), [transport]);
  const setLoop = (loop: boolean) => {
    loopRef.current = loop;
    transport.setLoop(loop);
  };
  return { transport, state, setLoop };
}
