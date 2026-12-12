// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { Loop24View } from "./Loop24View";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
  window.localStorage.clear();
});

const settle = (ms = 80) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const midi = {} as MidiConnectionView;

async function renderView() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Loop24View initialKeyIndex={0} initialMode="loop" midiView={midi} connected onBack={() => undefined} />));
  await settle(150);
  return host;
}

it("V440-U2: the loop starts at C with 24 keys, eight cards and 32 inputs", async () => {
  const host = await renderView();
  expect(host.querySelector<HTMLElement>('[data-testid="loop24-view"]')?.dataset.mode).toBe("loop");
  expect(host.querySelectorAll('[data-testid^="lp-key-"]')).toHaveLength(24);
  expect(host.querySelectorAll(".lp-card")).toHaveLength(8);
  expect(host.querySelector('[data-testid="lp-inputs"]')?.textContent).toContain("この調 0 / 32");
  expect(host.querySelector("button button")).toBeNull();
  expect(host.textContent).toContain("中指に替える");
  expect(host.textContent).toContain("次の調");
});

it("V440-U2: the guide switch hides the cards' words and keeps their height", async () => {
  const host = await renderView();
  const before = host.querySelector<HTMLElement>(".lp-card")!.getBoundingClientRect().height;
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="lp-guide"]')!.click());
  await settle();
  expect(host.querySelector<HTMLElement>('[data-testid="lp-guide"]')?.textContent).toContain("OFF");
  expect(host.querySelectorAll(".lp-card[data-blind]")).toHaveLength(8);
  expect(host.querySelector<HTMLElement>(".lp-card")!.getBoundingClientRect().height).toBe(before);
});

it("V440-U2: a key chip moves the loop to that key and starts at its first beat", async () => {
  const host = await renderView();
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="lp-key-3"]')!.click());
  await settle();
  expect(host.querySelector<HTMLElement>('[data-testid="loop24-view"]')?.dataset.keyIndex).toBe("3");
  expect(host.querySelector<HTMLElement>('[data-testid="lp-now"]')?.textContent).toContain("D マイナー");
  expect(host.querySelector<HTMLElement>('[data-testid="lp-inputs"]')?.textContent).toContain("0 / 32");
});
