// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { StageFrame, StageLane, StageResultHead, type LaneNote } from "./Stage";

/**
 * V430-FIX1b §3-3: the result head prints a band above the numbers — 「全部合いました」 for a perfect take,
 * 「よく合っています」 for a good one, and nothing when the practice has no verdict to give.
 */

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.replaceChildren(); });

async function mount(element: ReactNode): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
  return container;
}

const facts = [{ text: "合った 4", tone: "ok" as const }];
const band = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-testid='bp-verdict']");

describe("StageResultHead verdict band", () => {
  test("perfect: the green band with its mark, above the numbers", async () => {
    const container = await mount(<StageResultHead big="4 / 4" label="音が合いました" facts={facts} verdict="perfect" />);
    const element = band(container);
    expect(element).not.toBeNull();
    expect(element?.dataset.verdict).toBe("perfect");
    expect(element?.getAttribute("role")).toBe("status");
    expect(element?.textContent).toBe("全部合いました");
    expect(element?.querySelector("svg")).not.toBeNull();
    expect((element?.querySelector("svg"))?.getAttribute("width")).toBe("20");
    const big = container.querySelector("[data-testid='bp-result-big']");
    expect(big?.getAttribute("data-verdict")).toBe("perfect");
    expect(big?.textContent).toBe("4 / 4音が合いました");
  });

  test("good: the outline band and its words", async () => {
    const container = await mount(<StageResultHead big="3 / 4" label="音が合いました" facts={facts} verdict="good" />);
    const element = band(container);
    expect(element?.dataset.verdict).toBe("good");
    expect(element?.textContent).toBe("よく合っています");
    expect(container.querySelector("[data-testid='bp-result-big']")?.getAttribute("data-verdict")).toBe("good");
    // The facts and the numbers stay where they were.
    expect(container.querySelector("[data-testid='bp-result-big']")?.textContent).toBe("3 / 4音が合いました");
    expect(container.querySelectorAll("[data-testid='bp-result-facts'] li")).toHaveLength(1);
  });

  test("no verdict: no band at all (a self-rated result, or an ordinary one)", async () => {
    const container = await mount(<StageResultHead big="答え" label="お手本と比べて、自分で評価してください" facts={facts} />);
    expect(band(container)).toBeNull();
    expect(container.querySelector("[data-testid='bp-result-big']")).not.toBeNull();
    expect(container.querySelector("[data-testid='bp-result-big']")?.getAttribute("data-verdict")).toBeNull();
    expect(container.textContent).not.toContain("全部合いました");
    expect(container.textContent).not.toContain("よく合っています");
  });
});

describe("StageFrame tone", () => {
  test("perfect lights the stage brighter than good", async () => {
    const perfect = await mount(<StageFrame step={2} tone="perfect"><p>結果</p></StageFrame>);
    expect(perfect.querySelector(".bp-stage")?.getAttribute("data-tone")).toBe("perfect");
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    const good = await mount(<StageFrame step={2} tone="good"><p>結果</p></StageFrame>);
    expect(good.querySelector(".bp-stage")?.getAttribute("data-tone")).toBe("good");
  });
});


test("a fitted reference offers the same note and whole position in full or compact forms", async () => {
  const note: LaneNote = { kind:"ref", text:"D2", sub:"4弦 10F", compactPosition:"4–10", label:"D2 4弦 10", startBeat:0, durationBeats:.75 };
  const row = { label:"お手本", notes:[note] } as const;
  const container = await mount(<StageLane lengthBeats={8} beatsPerBar={4} rows={[row]} />);
  const cell = () => container.querySelector<HTMLElement>(".bp-note");
  const originalStyle = cell()?.getAttribute("style");
  expect(cell()?.title).toBe("");
  expect(cell()?.querySelector(".bp-reference-position")).toBeNull();
  await act(async () => root?.render(<StageLane lengthBeats={8} beatsPerBar={4} rows={[{ ...row, fitReference:true, positionLegend:"弦–フレット" }]} />));
  expect(cell()?.getAttribute("style")).toBe(originalStyle);
  // V5.0-REL: the browser title tooltip is not used (V420-UI-3); the note is named by aria-label.
  expect(cell()?.hasAttribute("title")).toBe(false);
  expect(cell()?.getAttribute("aria-label")).toBe(note.label);
  expect(container.querySelector(".bp-reference-legend")?.textContent).toBe("弦–フレット");
  expect(cell()?.querySelector(".bp-reference-pitch")?.textContent).toBe("D2");
  expect(cell()?.querySelector(".bp-reference-position")?.textContent).toBe("4弦 10F");
  expect(cell()?.querySelector(".bp-reference-position-compact")?.textContent).toBe("4–10");
});

test("the optional result detail is in the same footer as the unchanged keyboard guide", async () => {
  const container = await mount(<StageFrame step={2} keys="Space お手本 · R もう一度 · N 次の区間" footerDetail={<p>この区間の記録：8/8</p>}>比較</StageFrame>);
  expect(container.querySelector(".bp-foot > p")?.textContent).toBe("この区間の記録：8/8");
  expect(container.querySelector(".bp-foot-keys")?.textContent).toBe("Space お手本 · R もう一度 · N 次の区間");
});

test("an opted-in MIDI take keeps complete semantic note details without changing timing or reference labels", async () => {
  const cases = [
    ["ok", "✓", "B♭2", "✓", "合った B♭2"],
    ["pitch", "✗", "E♭2", "✗", "音が違う E♭2"],
    ["early", "早い", "113ms", "早", "早い 113ms B♭2"],
    ["late", "遅い", "D♭2", "遅", "大きく遅い D♭2(判定の幅の外)"],
    ["extra", "＋", "A2", "＋", "余分な音 A2"],
    ["miss", "抜け", undefined, "抜", "抜け"],
  ] as const;
  const judged: LaneNote[] = cases.map(([kind, text, sub,, label], index) => ({
    kind, text, sub, label, startBeat: index / 2, durationBeats: index === 4 ? .12 : .43,
  }));
  const ref: LaneNote = { kind: "ref", text: "B♭2", sub: "2弦 8", label: "B♭2 2弦 8", startBeat: 0, durationBeats: .43 };
  const rows = [{label:"お手本", notes:[ref]}, {label:"自分", notes:judged}] as const;
  const container = await mount(<StageLane lengthBeats={4} beatsPerBar={4} rows={rows} />);
  const cells = () => [...container.querySelectorAll<HTMLElement>('[aria-label="自分の段"] .bp-note')];
  const placement = () => cells().map((cell) => [cell.style.left,cell.style.width]);
  const before = placement();
  expect(cells().every((cell) => !cell.hasAttribute("data-fit-judgment"))).toBe(true);
  await act(async () => root?.render(<StageLane lengthBeats={4} beatsPerBar={4} fitJudgmentLabels rows={rows} />));
  expect(placement()).toEqual(before);
  const targets = cells();
  expect(targets).toHaveLength(cases.length);
  for (const [i, [kind, text, sub, compact, label]] of cases.entries()) {
    const box = targets[i];
    expect(box.dataset.kind).toBe(kind);
    expect(box.hasAttribute("data-fit-judgment")).toBe(true);
    expect(box.getAttribute("aria-label")).toBe(label);
    // V5.0-REL: the browser title tooltip is not used (V420-UI-3); the note is named by aria-label.
    expect(box.hasAttribute("title")).toBe(false);
    expect(box.querySelector(".bp-judgment-wide-mark")?.textContent).toBe(text);
    expect(box.querySelector(".bp-judgment-compact-mark")?.textContent).toBe(compact);
    expect(box.querySelector(".bp-judgment-detail")?.textContent).toBe(sub);
  }
  const original = container.querySelector('[aria-label="お手本の段"] .bp-note');
  expect(original?.getAttribute("aria-label")).toBe(ref.label);
  expect(original?.hasAttribute("data-fit-judgment")).toBe(false);
  expect(original?.querySelector("small")?.textContent).toBe(ref.sub);
});

test("Rhythm renders complete signed details and shares a pitch-free accessible name and tooltip", async () => {
  const timings = ["0ms", "+8ms", "-12ms", "+112ms"] as const;
  const own: LaneNote[] = timings.map((sub, i) => ({ kind:i < 3 ? "ok" : "late", text:i < 3 ? "✓" : "遅い",
    signedTiming:true, sub, label:`自分 ${i + 1} 音目 ${sub}`, startBeat:i, durationBeats:i === 0 ? .12 : .4 }));
  const container = await mount(<StageLane lengthBeats={4} beatsPerBar={4} fitJudgmentLabels rows={[{ label:"自分", notes:own }]} />);
  const cells = [...container.querySelectorAll<HTMLElement>(".bp-note")];
  expect(cells).toHaveLength(4);
  for (const [i, cell] of cells.entries()) {
    const detail = cell.querySelector(".bp-judgment-detail");
    expect(detail?.textContent).toBe(timings[i]);
    expect(detail?.getAttribute("data-detail-size")).toBe("signed-timing");
    expect(detail?.getAttribute("data-timing-length")).toBe(String(timings[i].length));
    // V5.0-REL: the browser title tooltip is not used (V420-UI-3); the note is named by aria-label.
    expect(cell.hasAttribute("title")).toBe(false);
    expect(cell.getAttribute("aria-label")).toBe(own[i].label);
  }
});
