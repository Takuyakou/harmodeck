export interface CloseBlocker {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Saved progression pages can save before window close without changing Capture. */
  onSave?: () => boolean | Promise<boolean>;
  saveLabel?: string;
}

const blockers = new Map<symbol, CloseBlocker>();

export function registerCloseBlocker(blocker: CloseBlocker): () => void {
  const id = Symbol("close-blocker");
  blockers.set(id, blocker);
  return () => {
    blockers.delete(id);
  };
}

export function firstCloseBlocker(): CloseBlocker | undefined {
  return blockers.values().next().value;
}

/** review #34: every screen with unsaved edits, in the order they registered. */
export function closeBlockers(): CloseBlocker[] {
  return [...blockers.values()];
}

export function hasCloseBlockers(): boolean {
  return blockers.size > 0;
}

/**
 * P10.0-07: the close confirmation inside the app (spec v2.5 §10.2). The App mounts one
 * host that shows it as an in-app dialog; a window without that host (Live MIDI) keeps
 * the OS dialog. A confirm resolves true to close, false to stay.
 */
export type CloseDialogRequest =
  | { kind: "confirm"; blocker: CloseBlocker }
  | { kind: "error"; message: string };

type CloseDialogHost = (request: CloseDialogRequest) => Promise<boolean>;

let host: CloseDialogHost | undefined;
/** V434-R1 H-20: the answers a mounted host still owes; leaving the host answers them 「閉じない」. */
const pendingAnswers = new Set<(value: boolean) => void>();

function settlePendingAnswers(value: boolean): void {
  for (const resolve of pendingAnswers) resolve(value);
  pendingAnswers.clear();
}

export function registerCloseDialogHost(next: CloseDialogHost): () => void {
  // A replaced host cannot answer the dialog the old one is showing: the window stays open.
  settlePendingAnswers(false);
  host = next;
  return () => {
    if (host !== next) return;
    settlePendingAnswers(false);
    host = undefined;
  };
}

/** The in-app answer, or undefined when no host is mounted in this window. */
export function showCloseDialogInApp(request: CloseDialogRequest): Promise<boolean> | undefined {
  if (!host) return undefined;
  const shown = host;
  return new Promise<boolean>((resolve) => {
    const answer = (value: boolean) => {
      if (!pendingAnswers.delete(answer)) return;
      resolve(value);
    };
    pendingAnswers.add(answer);
    shown(request).then(answer, () => answer(false));
  });
}
