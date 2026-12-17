// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { AnalysisSession } from "../../domain/midi/preAnalysis/types";
import type { ProgressionBlockCandidate } from "../../domain/types";
import { sourceBasslineAnalysisAuthority } from "../../domain/sourceBassline";
import { useWorkspaceBassline } from "./workspaceBassline";
import { playbackController } from "../../audio/playbackController";
import { sourceBasslineSnapshotSchema } from "../../domain/sourceBassline";

/**
 * P10.0-07 / V420-UI-1: the source-bassline save integration in the correction workspace. The part is
 * chosen from the start and the range is always the one being saved, so the switch alone is the consent.
 */

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
afterEach(() => host?.remove());

const candidate = (id: string, label = "Cmaj7"): ProgressionBlockCandidate => ({
  id,
  startBar: 1,
  endBar: 2,
  lengthBars: 2,
  chords: [{
    bar: 1,
    beat: 1,
    durationBeats: 4,
    chord: { root: 0, quality: "maj7", tensions: [], label },
    confidence: 1,
    alternatives: [],
    warnings: [],
  }],
  summaryText: "Synthetic",
  confidence: 1,
  labels: [],
  warnings: [],
});

function voiceOf(id: string): AnalysisSession["voices"][number] {
  return { id, sourceId: "source", trackIndex: 0, channel: 0, programNumbers: [33], displayName: `Bass ${id}`, hasProgramChanges: false, isDrum: false, noteCount: 4, autoRole: "bass", autoRoleConfidence: 1, assignedRole: "bass", included: true, visible: true, muted: false, solo: false };
}

function session(withBass = true, secondBass = false): AnalysisSession {
  const pitches = (id: string, top: number) => [
    { sourceId: "source", voiceId: id, trackIndex: 0, channel: 0, pitch: top, velocity: 0.8, startBeat: 0, durationBeats: 1, startTick: 0, durationTick: 480, ticksPerQuarter: 480 },
    { sourceId: "source", voiceId: id, trackIndex: 0, channel: 0, pitch: top + 2, velocity: 0.8, startBeat: 7, durationBeats: 1, startTick: 3360, durationTick: 480, ticksPerQuarter: 480 },
    { sourceId: "source", voiceId: id, trackIndex: 0, channel: 0, pitch: top + 4, velocity: 0.8, startBeat: 8, durationBeats: 1, startTick: 3840, durationTick: 480, ticksPerQuarter: 480 },
    { sourceId: "source", voiceId: id, trackIndex: 0, channel: 0, pitch: top + 5, velocity: 0.8, startBeat: 15, durationBeats: 1, startTick: 7200, durationTick: 480, ticksPerQuarter: 480 },
  ];
  return {
    id: "session",
    masterSourceId: "source",
    sources: [{ id: "source", displayName: "Synthetic", smfType: 1, ppq: 480, durationBeats: 16, durationTick: 7680, tempoMap: [{ beat: 0, bpm: 120 }], timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }], bytes: new Uint8Array(), visible: true, muted: false }],
    voices: withBass ? [voiceOf("bass"), ...(secondBass ? [voiceOf("bass-2")] : [])] : [],
    notes: withBass ? [...pitches("bass", 36), ...(secondBass ? pitches("bass-2", 43) : [])] : [],
    controlChanges: [],
    preset: "custom",
    warnings: [],
  };
}

type Bassline = ReturnType<typeof useWorkspaceBassline>;

function harness(analysisSession: AnalysisSession, fingerprintOverride?: string, editPitches = false) {
  host = document.createElement("div");
  document.body.append(host);
  const fingerprint = fingerprintOverride ?? sourceBasslineAnalysisAuthority(analysisSession);
  if (!fingerprint) throw new Error("Synthetic analysis authority is required.");
  let latest: Bassline | undefined;
  function Harness({ range }: { range: ProgressionBlockCandidate }) {
    const bassline = useWorkspaceBassline(analysisSession, fingerprint, 4, editPitches ? playbackController : undefined);
    latest = bassline;
    return <div>{bassline.panel(range)}</div>;
  }
  const root = createRoot(host);
  return { root, Harness, latest: () => latest! };
}

const toggle = () => host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-switch"]')!;

describe("workspace source bassline (V420-UI-1: the switch is the consent)", () => {
  it("is off at first and gives the snapshot once the switch is on", async () => {
    const setup = harness(session());
    const first = candidate("range-1");
    await act(async () => setup.root.render(<setup.Harness range={first} />));
    expect(host.querySelector("select")).toBeNull();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(setup.latest().forSave(first)).toBeUndefined();

    await act(async () => toggle().click());
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    const stored = setup.latest().forSave(first);
    expect(stored?.sourceKind).toBe("selected-bass-voice");
    expect(stored?.notes).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toMatch(/voiceId|sourceId|displayName|path|filename|device|bytes/i);

    // P17-02: after a cut, the snapshot can be read from the original bars…
    const mapped = setup.latest().forSave(first, { startBar: 3, endBar: 4 });
    expect(mapped?.notes.map((note) => note.pitch)).toEqual([40, 41]);
    // …and a range that crosses the cut gets no bass at all.
    expect(setup.latest().forSave(first, null)).toBeUndefined();

    // Another range (other chords): the consent does not carry over.
    const second = candidate("range-2", "Am7");
    await act(async () => setup.root.render(<setup.Harness range={second} />));
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(setup.latest().forSave(second)).toBeUndefined();
    await act(async () => setup.root.unmount());
  });

  it("starts on the first bass part and turns off when another part is chosen", async () => {
    const setup = harness(session(true, true));
    const first = candidate("range-1");
    await act(async () => setup.root.render(<setup.Harness range={first} />));
    const select = () => host.querySelector<HTMLSelectElement>('[data-testid="source-bassline-voice"]')!;
    expect(select().value).toBe("bass");

    await act(async () => toggle().click());
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(setup.latest().forSave(first)?.notes).toHaveLength(2);

    await act(async () => {
      select().value = "bass-2";
      select().dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(setup.latest().forSave(first)).toBeUndefined();
    await act(async () => setup.root.unmount());
  });

  it("shows nothing when the song has no bass part to keep", async () => {
    const setup = harness(session(false), "fingerprint");
    await act(async () => setup.root.render(<setup.Harness range={candidate("range-1")} />));
    expect(host.querySelector('[data-testid="source-bassline-capture-panel"]')).toBeNull();
    await act(async () => setup.root.unmount());
  });
});


it("R6 stages source pitches and consent, discards Escape changes, and saves only Apply's exact edits", async () => {
  const setup = harness(session(), undefined, true);
  const range = candidate("edit");
  await act(async () => setup.root.render(<setup.Harness range={range} />));
  const open = host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-open"]')!;
  const sheet = () => document.body.querySelector<HTMLElement>('[role="dialog"][aria-labelledby]')!;
  const doEdit = async () => {
    await act(async () => open.click());
    expect(sheet().textContent).toContain("1〜2 小節");
    const first = sheet().querySelector<HTMLButtonElement>('[data-testid="source-bassline-pitch"]')!;
    await act(async () => first.click());
    await act(async () => sheet().querySelector<HTMLButtonElement>('button[aria-label="半音上げる"]')!.click());
    await act(async () => sheet().querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  };
  open.focus();
  await doEdit();
  expect(setup.latest().forSave(range)).toBeUndefined();
  await act(async () => sheet().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(open);
  expect(setup.latest().forSave(range)).toBeUndefined();

  await doEdit();
  const apply = () => [...sheet().querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "反映")!;
  await act(async () => apply().click());
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  const edited = setup.latest().forSave(range)!;
  expect(sourceBasslineSnapshotSchema.safeParse(edited).success).toBe(true);
  expect(edited.notes[0]?.pitch).toBe(37);
  expect(edited.notes[0]?.start).toEqual({ numerator: 0, denominator: 1 });
  expect(edited.notes[0]?.duration).toEqual({ numerator: 1, denominator: 1 });
  expect(setup.latest().forSave(range, { startBar: 3, endBar: 4 })?.notes[0]?.pitch).toBe(40);
  await act(async () => open.click());
  const reset = [...sheet().querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "元の音に戻す")!;
  await act(async () => reset.click());
  expect(setup.latest().forSave(range)?.notes[0]?.pitch).toBe(37);
  await act(async () => apply().click());
  expect(setup.latest().forSave(range)?.notes[0]?.pitch).toBe(36);
  await act(async () => setup.root.unmount());
});

it("R6 range handoff keeps draft on back, confirms discard, reopens the actual range and resets opt-in", async () => {
  host = document.createElement("div");
  document.body.append(host);
  const input = session();
  const token = sourceBasslineAnalysisAuthority(input);
  const bounds = { startBar: 1, endBar: 4 };
  let currentRange: { startBar: number; endBar: number };
  function Harness() {
    const [scope, setScope] = useState<{ startBar: number; endBar: number } | undefined>({ startBar: 1, endBar: 2 });
    const [reopen, setReopen] = useState(false);
    const range = scope ?? bounds;
    currentRange = range;
    const bassline = useWorkspaceBassline(input, token, 4, playbackController);
    return bassline.panel({ ...candidate("handoff"), ...range, lengthBars: range.endBar - range.startBar === 1 ? 2 : 4 }, undefined, {
      bounds, whole: !scope, reopen, currentBar: 3,
      changeRange: (changed) => { setScope(changed); setReopen(true); return undefined; },
      close: () => setReopen(false),
    });
  }
  const root = createRoot(host);
  await act(async () => root.render(<Harness />));
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const open = host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-open"]')!;
  const note = () => dialog().querySelector<HTMLButtonElement>('[data-testid="source-bassline-pitch"]')!;
  const consent = () => dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const byText = (text: string) => [...dialog().querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent?.trim() === text)!;
  const click = (button: HTMLButtonElement | HTMLInputElement) => act(async () => button.click());
  const change = (name: string, value: string) => act(async () => {
    const field = [...dialog().querySelectorAll<HTMLInputElement>("input[type=number]")].find(x => x.labels?.[0]?.textContent === name)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  try {
    open.focus();
    await click(open);
    const unedited = note().getAttribute("aria-label");
    await click(note());
    await click(dialog().querySelector<HTMLButtonElement>('button[aria-label="半音上げる"]')!);
    await click(consent());
    const edited = note().getAttribute("aria-label");
    expect(edited).not.toBe(unedited);
    expect(consent().checked).toBe(true);
    await click(byText("範囲を選ぶ"));
    await click(byText("選択中の小節から"));
    await change("終了小節", "1");
    await click(byText("この範囲にする"));
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain("正しい順");
    expect(currentRange!).toEqual({ startBar: 1, endBar: 2 });
    await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(note().getAttribute("aria-label")).toBe(edited);
    expect(consent().checked).toBe(true);
    expect(document.activeElement).toBe(byText("範囲を選ぶ"));

    // Applying the Bass sheet does not save to Deck. Reopening must not silently throw away that draft.
    await click(byText("反映"));
    expect(document.querySelector('[role=dialog]')).toBeNull();
    await click(host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-open"]')!);
    expect(note().getAttribute("aria-label")).toBe(edited);
    expect(consent().checked).toBe(true);
    await click(byText("範囲を選ぶ"));
    await click(byText("選択中の小節から"));
    await change("終了小節", "4");
    await click(byText("この範囲にする"));
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain("未反映");
    expect(currentRange!).toEqual({ startBar: 1, endBar: 2 });
    await click(byText("編集を破棄して範囲を変更"));
    expect(currentRange!).toEqual({ startBar: 3, endBar: 4 });
    expect(dialog().querySelector("h2")?.textContent).toBe("元のベースライン");
    expect(dialog().textContent).toContain("3〜4 小節");
    expect(note().getAttribute("aria-label")).toContain("E2");
    expect(consent().checked).toBe(false);
    await click(byText("範囲を選ぶ"));
    await click(byText("曲全体"));
    expect(currentRange!).toEqual(bounds);
    expect(dialog().querySelector("h2")?.textContent).toBe("元のベースライン");
    expect(dialog().textContent).toContain("1〜4 小節");
    expect(note().getAttribute("aria-label")).toBe(unedited);
    expect(consent().checked).toBe(false);
  } finally {
    await act(async () => root.unmount());
  }
});
