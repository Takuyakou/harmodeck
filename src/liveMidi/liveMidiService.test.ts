import { describe, expect, it, vi } from "vitest";
import type { LiveMidiBridge } from "./bridge";
import { resolvePreferredInput } from "./deviceSelection";
import { LiveMidiService } from "./liveMidiService";
import type { LiveMidiDevice, RawLiveMidiEventBatch } from "./types";

const devices: LiveMidiDevice[] = [
  { backendId: "a", name: "Keyboard", index: 0 },
  { backendId: "b", name: "Keyboard", index: 1 },
];

function bridge() {
  let batchHandler: ((batch: RawLiveMidiEventBatch) => void) | undefined;
  const value: LiveMidiBridge = {
    listInputs: vi.fn(async () => devices),
    openInput: vi.fn(async () => "connection-new"),
    closeInput: vi.fn(async () => undefined),
    listenBatches: vi.fn(async (handler) => {
      batchHandler = handler;
      return () => undefined;
    }),
  };
  return { value, emit: (batch: RawLiveMidiEventBatch) => batchHandler?.(batch) };
}

describe("LiveMidiService", () => {
  it("a device scan that began before a switch cannot disconnect the new input", async () => {
    const mock = bridge();
    const service = new LiveMidiService(mock.value);
    await service.start(devices[0]);
    let resolve!: (list: LiveMidiDevice[]) => void;
    vi.mocked(mock.value.listInputs).mockReturnValueOnce(new Promise(ok => {resolve=ok;}));
    const pending = service.refreshDevices();
    await service.start(devices[1]);
    resolve([devices[0]]);
    await pending;
    expect(service.getSnapshot()).toMatchObject({status:"connected",selected:devices[1]});
  });

  it("discards stale batches from an earlier connection", async () => {
    const mock = bridge();
    const service = new LiveMidiService(mock.value);
    const received = vi.fn();
    service.subscribeBatches(received);
    await service.start(devices[0]);

    mock.emit({ connectionId: "connection-old", events: [] });
    mock.emit({ connectionId: "connection-new", events: [{ timestampMs: 1, status: 144, channel: 0, data1: 60, data2: 100 }] });

    expect(received).toHaveBeenCalledTimes(1);
    expect(service.getSnapshot().status).toBe("connected");
  });

  it("clears the selected input when it disappears", async () => {
    const mock = bridge();
    vi.mocked(mock.value.listInputs).mockResolvedValueOnce(devices).mockResolvedValueOnce([]);
    const service = new LiveMidiService(mock.value);
    await service.refreshDevices();
    await service.start(devices[0]);
    await service.refreshDevices();
    expect(service.getSnapshot().status).toBe("disconnected");
    expect(service.getSnapshot().selected).toBeUndefined();
  });

  // V434-R1 H-08: a transient enumeration error must not turn a healthy connection into "error".
  it("keeps a connected session when a device scan fails", async () => {
    const mock = bridge();
    const service = new LiveMidiService(mock.value);
    await service.refreshDevices();
    await service.start(devices[0]);
    vi.mocked(mock.value.listInputs).mockRejectedValueOnce(new Error("unplugged"));
    const listed = await service.refreshDevices();
    expect(service.getSnapshot().status).toBe("connected");
    expect(listed).toEqual(devices);
    expect(service.getSnapshot().devices).toEqual(devices);
    expect(service.getSnapshot().selected?.backendId).toBe("a");
  });

  // V433 review #18: a start still waiting for its listener must not take over or close a newer connection.
  it("keeps the newer connection when an older start's listener arrives late", async () => {
    const mock = bridge();
    const unlistens = [vi.fn(), vi.fn()];
    let releaseFirst!: () => void;
    vi.mocked(mock.value.listenBatches)
      .mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => { releaseFirst = resolve; });
        return unlistens[0];
      })
      .mockImplementationOnce(async () => unlistens[1]);
    vi.mocked(mock.value.openInput).mockResolvedValueOnce("connection-b");
    const service = new LiveMidiService(mock.value);
    const first = service.start(devices[0]);
    await vi.waitFor(() => expect(mock.value.listenBatches).toHaveBeenCalledTimes(1));
    expect(await service.start(devices[1])).toBe(true);
    const closesBefore = vi.mocked(mock.value.closeInput).mock.calls.length;
    releaseFirst();
    expect(await first).toBe(false);
    expect(unlistens[0]).toHaveBeenCalledTimes(1);
    expect(unlistens[1]).not.toHaveBeenCalled();
    expect(mock.value.closeInput).toHaveBeenCalledTimes(closesBefore);
    expect(service.getSnapshot()).toMatchObject({ status: "connected", connectionId: "connection-b", selected: devices[1] });
  });

  it("does not let an older failed start close a newer connection", async () => {
    const mock = bridge();
    let failFirst!: (error: Error) => void;
    vi.mocked(mock.value.openInput)
      .mockImplementationOnce(() => new Promise<string>((_, reject) => { failFirst = reject; }))
      .mockResolvedValueOnce("connection-b");
    const service = new LiveMidiService(mock.value);
    const first = service.start(devices[0]);
    await vi.waitFor(() => expect(mock.value.openInput).toHaveBeenCalledTimes(1));
    expect(await service.start(devices[1])).toBe(true);
    const closesBefore = vi.mocked(mock.value.closeInput).mock.calls.length;
    failFirst(new Error("late failure"));
    expect(await first).toBe(false);
    expect(mock.value.closeInput).toHaveBeenCalledTimes(closesBefore);
    expect(service.getSnapshot()).toMatchObject({ status: "connected", connectionId: "connection-b" });
  });

  it("does not write idle over a start that came after the stop", async () => {
    const mock = bridge();
    let finishClose!: () => void;
    vi.mocked(mock.value.closeInput).mockImplementationOnce(() => new Promise<void>((resolve) => { finishClose = resolve; }));
    const service = new LiveMidiService(mock.value);
    const stopping = service.stop();
    const starting = service.start(devices[0]);
    finishClose();
    await Promise.all([stopping, starting]);
    expect(service.getSnapshot()).toMatchObject({ status: "connected", selected: devices[0] });
  });
});

describe("resolvePreferredInput", () => {
  it("uses a stable id before name and index", () => {
    expect(resolvePreferredInput(devices, { backendId: "b", name: "Keyboard", previousIndex: 0 })).toEqual(devices[1]);
  });

  it("does not auto-select duplicate names without an index match", () => {
    expect(resolvePreferredInput(devices, { name: "Keyboard" })).toBeUndefined();
    expect(resolvePreferredInput(devices, { name: "Keyboard", previousIndex: 1 })).toEqual(devices[1]);
  });
});
