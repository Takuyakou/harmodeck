import type { UnlistenFn } from "@tauri-apps/api/event";
import { tauriLiveMidiBridge, type LiveMidiBridge } from "./bridge";
import type {
  LiveMidiConnectionStatus,
  LiveMidiDevice,
  RawLiveMidiEventBatch,
} from "./types";

export interface LiveMidiServiceSnapshot {
  devices: LiveMidiDevice[];
  selected?: LiveMidiDevice;
  connectionId?: string;
  status: LiveMidiConnectionStatus;
  error?: string;
}

type SnapshotListener = (snapshot: LiveMidiServiceSnapshot) => void;
type BatchListener = (batch: RawLiveMidiEventBatch) => void;

export class LiveMidiService {
  private snapshot: LiveMidiServiceSnapshot = { devices: [], status: "idle" };
  private snapshotListeners = new Set<SnapshotListener>();
  private batchListeners = new Set<BatchListener>();
  private unlisten?: UnlistenFn;
  private operation = 0;
  private refresh = 0;

  constructor(private readonly bridge: LiveMidiBridge = tauriLiveMidiBridge) {}

  getSnapshot = (): LiveMidiServiceSnapshot => this.snapshot;

  subscribe = (listener: SnapshotListener): (() => void) => {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  };

  subscribeBatches = (listener: BatchListener): (() => void) => {
    this.batchListeners.add(listener);
    return () => this.batchListeners.delete(listener);
  };

  async refreshDevices(): Promise<LiveMidiDevice[]> {
    const request = ++this.refresh;
    const operation = this.operation;
    const stale = () => request !== this.refresh || operation !== this.operation;
    try {
      const devices = await this.bridge.listInputs();
      if (stale()) return this.snapshot.devices;
      this.update({ devices });
      if (!stale() && this.snapshot.status !== "connecting" && this.snapshot.selected && !devices.some((device) => device.backendId === this.snapshot.selected?.backendId)) {
        await this.stop("disconnected");
      }
      return devices;
    } catch (error) {
      if (stale()) return this.snapshot.devices;
      // V434-R1 H-08: a transient enumeration error (one device unplugged mid-scan) must not turn a healthy
      // connection into "error", which stops automatic reconnection. Keep the devices and status we had.
      if (this.snapshot.status === "connected" || this.snapshot.status === "connecting") {
        this.update({ error: messageFrom(error) });
        return this.snapshot.devices;
      }
      this.update({ status: "error", error: messageFrom(error) });
      return this.snapshot.devices;
    }
  }

  async start(device: LiveMidiDevice): Promise<boolean> {
    const operation = ++this.operation;
    await this.closeTransport();
    if (operation !== this.operation) return false;
    this.update({ selected: device, status: "connecting", error: undefined, connectionId: undefined });
    // V433 review #18: a newer start/stop owns the transport; a stale start only lets go of its own
    // listener (the newer one's closeTransport already let go of an assigned one) and closes nothing.
    try {
      const unlisten = await this.bridge.listenBatches((batch) => this.acceptBatch(batch));
      if (operation !== this.operation) {
        unlisten();
        return false;
      }
      this.unlisten = unlisten;
      const connectionId = await this.bridge.openInput(device);
      // shortcut: a newer open replaces this one in Rust and a newer stop's close was sent after this open;
      // only if the two blocking threads take the lock out of order does this input stay open (until the next start/stop).
      if (operation !== this.operation) return false;
      this.update({ connectionId, status: "connected", error: undefined });
      return true;
    } catch (error) {
      if (operation !== this.operation) return false;
      await this.closeTransport();
      if (operation === this.operation) {
        this.update({ status: "error", connectionId: undefined, error: messageFrom(error) });
      }
      return false;
    }
  }

  async stop(status: LiveMidiConnectionStatus = "idle"): Promise<void> {
    const operation = ++this.operation;
    await this.closeTransport();
    if (operation !== this.operation) return;
    this.update({ status, selected: undefined, connectionId: undefined, error: undefined });
  }

  private acceptBatch(batch: RawLiveMidiEventBatch) {
    if (!this.snapshot.connectionId || batch.connectionId !== this.snapshot.connectionId) return;
    this.batchListeners.forEach((listener) => listener(batch));
  }

  private async closeTransport() {
    this.unlisten?.();
    this.unlisten = undefined;
    try {
      await this.bridge.closeInput();
    } catch {
      // A failed close must not keep stale frontend state alive.
    }
  }

  private update(changes: Partial<LiveMidiServiceSnapshot>) {
    this.snapshot = { ...this.snapshot, ...changes };
    this.snapshotListeners.forEach((listener) => listener(this.snapshot));
  }
}

export const liveMidiService = new LiveMidiService();

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
