// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { TenTriadWarmupView } from "./TenTriadWarmupView";
import { DailyWarmups } from "./DailyWarmups";
import { emptyHarmonyLabFile } from "../../../domain/harmonyLab/types";
import type { MidiConnectionView } from "../../../liveMidi/connectionView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
  window.localStorage.clear();
});

const settle = (ms = 60) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const midi = {} as MidiConnectionView;

async function renderView() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<TenTriadWarmupView initialKey={0} midiView={midi} connected onBack={() => undefined} />));
  await settle(150);
  return host;
}

it("V440: the practice starts at C with ten cards, 120 inputs and no nested buttons", async () => {
  const host = await renderView();
  const view = host.querySelector<HTMLElement>('[data-testid="ten-triad-warmup"]')!;
  expect(view.dataset.key).toBe("0");
  expect(host.querySelectorAll('[data-testid^="tt-card-"]')).toHaveLength(10);
  expect(host.querySelector('[data-testid="tt-inputs"]')?.textContent).toContain("入力 0 / 120");
  expect(host.querySelectorAll(".wu-note")).toHaveLength(12);
  expect(host.querySelectorAll(".tt-card .tt-dots i")).toHaveLength(120);
  expect(host.textContent).not.toContain("1·1");
  const once = [...host.querySelectorAll<HTMLElement>('[role="radio"]')].find(el => el.textContent === "1往復")!;
  await act(async () => once.click());
  expect(host.querySelector('[data-testid="tt-inputs"]')?.textContent).toContain("入力 0 / 60");
  expect(host.querySelector("button button")).toBeNull();
  expect(host.textContent).toContain("F♯dim/C");
});

it("V440: a key chip starts that key and the order switch is present", async () => {
  const host = await renderView();
  const key = host.querySelector<HTMLButtonElement>('[data-testid="tt-key-3"]')!;
  await act(async () => key.click());
  await settle();
  expect(host.querySelector<HTMLElement>('[data-testid="ten-triad-warmup"]')?.dataset.key).toBe("3");
  const order = [...host.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find((group) => group.getAttribute("aria-label") === "並び");
  expect(order?.textContent).toContain("半音順");
  expect(order?.textContent).toContain("5度圏");
});

it("V440: chord mode shows ten inputs and keeps the repeat switch disabled", async () => {
  const host = await renderView();
  const chord = [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((button) => button.textContent === "和音押し")!;
  await act(async () => chord.click());
  await settle();
  expect(host.querySelector('[data-testid="tt-inputs"]')?.textContent).toContain("入力 0 / 10");
  const repeat = [...host.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find((group) => group.getAttribute("aria-label") === "反復");
  expect(repeat?.querySelector<HTMLButtonElement>('[role="radio"]')?.disabled).toBe(true);
});

it("R6: the home offers the three numbered warm-up cards, real starts and no nested start button", async () => {
  const opened: number[] = [];
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<DailyWarmups file={emptyHarmonyLabFile()} onOpenCof={() => undefined} onOpenTenTriads={(key) => opened.push(key)} onOpenLoop24={(key) => opened.push(100 + key)} />));
  await settle(200);
  expect(host.querySelectorAll(".daily-item")).toHaveLength(3);
  expect(host.querySelector('[data-testid="harmony-lab-map-loop24"]')).toBeTruthy();
  expect(host.querySelectorAll('[data-testid^="map-lp-pair-"]')).toHaveLength(12);
  const warmups = [...host.querySelectorAll(".daily-item")];
  expect(warmups.map((card) => card.querySelector(".daily-info b")?.textContent)).toEqual(["01","02","03"]);
  expect(warmups.map((card) => card.querySelector("strong")?.textContent)).toEqual([
    "5度圏ウォームアップ","10トライアドウォームアップ","24調ループ",
  ]);
  expect(warmups.every((card) => card.querySelector(".daily-start")?.getAttribute("aria-description")?.includes("今日の1キー"))).toBe(true);
  expect(host.querySelectorAll("button button")).toHaveLength(0);
  expect([...host.querySelectorAll("button")].some((button) => button.textContent === "続きから" || button.textContent === "今日の1キーを始める")).toBe(false);
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="harmony-lab-map-loop24"]')!.click());
  expect(opened).toContain(100);
});
