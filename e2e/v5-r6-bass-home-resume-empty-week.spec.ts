import { expect, test, type Page } from "@playwright/test";
import {
  addSourceBasslineHistoryEntry, createEmptyPracticeFile,
} from "../src/features/bass-practice/infra/repository/practiceRepository";
import { openApp } from "./helpers/app";

const practiceKey = "loop-vault:practice-v1:data";
const clock = new Date("2026-12-16T03:00:00.000Z");
const daily = [2, 5, 0, 6, 3, 0, 2] as const;
const modeLabels = [
  ["degree", "度数"],
  ["rhythm", "リズム"],
  ["root-motion", "ルートの動き"],
  ["bassline", "コード進行のベース"],
  ["midi", "MIDI のベースライン"],
] as const;
function fixture(completedAt: string) {
  return {
    ...addSourceBasslineHistoryEntry(createEmptyPracticeFile(new Date(completedAt)), {
      id: "qa-r6-source-history",
      version: 1,
      completedAt,
      source: {
        kind: "source-bassline",
        reference: {
          ideaId: "00000000-0000-4000-8000-000000003201",
          blockId: "00000000-0000-4000-8000-000000003202",
        },
        snapshotSchemaVersion: 1,
        snapshotSignature: "0f8cad6c9bddea6e8c2a6ea056455b33fa224cc888656c8e8af74253a91a743c",
        capturedHarmonySignature: "2add0e7548643ee6bee907286234e1a6bd5217e6e125afe3a6277b8cdc48f2da",
      },
      window: { requestedBars: 2, startBar: 3, endBar: 4, actualBars: 2 },
      level: 3,
      monophonicProjection: true,
      facts: {
        croppedSourceNoteCount: 8, projectedNoteCount: 8, omittedSimultaneousNoteCount: 0,
        boundaryClippedNoteCount: 0, overlapClippedNoteCount: 0, pitchReplacementCount: 0,
      },
      capturedHarmonyComparison: "match",
      selfReview: "completed",
    }),
    revision: 1,
  };
}

function withRecordedWeek() {
  const base = fixture("2026-12-01T00:00:00.000Z");
  const [original] = base.sourceBasslineHistory;
  return daily.reduce((file, count, day) => {
    const start = Date.parse(`2026-12-${10 + day}T00:00:00.000Z`);
    for (let i = 0; i < count; i += 1) {
      file = addSourceBasslineHistoryEntry(file, {
        ...original!, id: `qa-r6-recorded-week-${day}-${i}`,
        completedAt: new Date(start + i * 60_000).toISOString(),
      });
    }
    return file;
  }, { ...base, sourceBasslineHistory: [] as typeof base.sourceBasslineHistory });
}

async function openResumeHome(page: Page, file: ReturnType<typeof fixture>) {
  const bytes = JSON.stringify(file);
  await page.clock.setFixedTime(clock);
  await page.addInitScript(({ practiceKey, bytes }) => {
    localStorage.setItem("loop-vault:app-skin:v1", "paper");
    if (localStorage.getItem(practiceKey) === null) localStorage.setItem(practiceKey, bytes);
  }, { practiceKey, bytes });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  const home = page.getByTestId("bass-practice-home");
  await expect(home.getByTestId("bass-home-resume")).toContainText("コード進行のベース");
  const read = () => page.evaluate(key => localStorage.getItem(key), practiceKey);
  // App ensures the default Degree session as soon as Bass Practice opens, even on Home.
  // Prove that one empty administrative session is the only change before any exercise.
  await expect.poll(async () => JSON.parse((await read())!).revision).toBe(file.revision + 1);
  const enteredBytes = (await read())!;
  const { revision, updatedAt, sessions, ...content } = JSON.parse(enteredBytes) as typeof file;
  expect(revision).toBe(file.revision + 1);
  expect(updatedAt).toBe(clock.toISOString());
  expect(sessions).toEqual([{
    id: expect.any(String), mode: "degree", startedAt: clock.toISOString(), targetCount: file.settings.sessionTargetCount,
    completedCount: 0, attemptIds: [], abandoned: false,
  }]);
  expect(sessions[0]?.id).toBeTruthy();
  expect({ ...content, revision: file.revision, updatedAt: file.updatedAt, sessions: file.sessions }).toEqual(file);
  return { home, enteredBytes, read };
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Paper Bass resumes older history and keeps the empty week fully in view at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const { home, enteredBytes, read } = await openResumeHome(page, fixture("2026-12-01T00:00:00.000Z"));
    const week = home.getByTestId("bass-home-week");
    const summary = home.getByTestId("bass-home-week-sum");
    const resume = home.getByTestId("bass-home-resume-open");
    await expect(week).toHaveCSS("height", viewport.width === 768 ? "74px" : "92px");
    await expect(week.locator(".lv-bh-week-day")).toHaveCount(7);
    for (const bar of await week.locator(".lv-bh-week-day > i").all()) {
      await expect(bar).toHaveAttribute("style", /height: 0%/);
    }
    await expect(summary).toHaveText("この 7 日は、まだ弾いていません");
    await expect(summary).toBeInViewport({ ratio: 1 });
    await expect(resume).toBeInViewport({ ratio: 1 });
    await expect(home.getByTestId("bass-home-card")).toHaveCount(5);
    for (const card of await home.getByTestId("bass-home-card").all()) await expect(card).toBeInViewport({ ratio: 1 });
    await expect(home.getByRole("img", { name: /^指板：/ })).toBeInViewport({ ratio: 1 });
    expect(await read()).toBe(enteredBytes);
    const geometry = await summary.evaluate(element => {
      const main = element.closest("#main-content")!;
      const limit = Math.min(innerHeight, main.getBoundingClientRect().bottom);
      const ink = document.createRange();
      ink.selectNodeContents(element);
      const textBottom = Math.max(...[...ink.getClientRects()].map(rect => rect.bottom));
      return { limit, textBottom, scrollTop: main.scrollTop, scrollOverflow: main.scrollHeight - main.clientHeight };
    });
    expect(geometry.limit - geometry.textBottom).toBeGreaterThanOrEqual(0);
    expect(geometry.scrollTop).toBe(0);
    expect(geometry.scrollOverflow).toBeLessThanOrEqual(1);
    await info.attach("paper-bass-resume-empty-week", { body: JSON.stringify(geometry), contentType: "application/json" });
    await page.screenshot({ path: info.outputPath("paper-bass-resume-empty-week.png") });

    if (viewport.width === 768) { await resume.focus(); await page.keyboard.press("Enter"); }
    else await resume.click();
    const practice = page.getByTestId("bassline-echo-view");
    await expect(practice).toBeVisible();
    await expect(practice).toHaveAttribute("data-stage-step", "0");
    expect(await read()).toBe(enteredBytes);
  });
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Paper Bass keeps a true 18-attempt week and five entry actions at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const { home, enteredBytes, read } = await openResumeHome(page, withRecordedWeek());
    const week = home.getByTestId("bass-home-week");
    const summary = home.getByTestId("bass-home-week-sum");
    const resume = home.getByTestId("bass-home-resume-open");
    await expect(week).toHaveCSS("height", viewport.width === 768 ? "74px" : "92px");
    await expect(summary).toHaveText("この 7 日で 18 回");
    await expect(summary).toBeInViewport({ ratio: 1 });
    await expect(resume).toBeInViewport({ ratio: 1 });
    await expect(week.locator(".lv-bh-week-day")).toHaveCount(7);
    const ratios = await week.locator(".lv-bh-week-day > i").evaluateAll(bars => bars.map(bar => (bar as HTMLElement).style.height));
    expect(ratios).toEqual(daily.map(value => Math.round(100 * value / 6) + "%"));
    expect(await read()).toBe(enteredBytes);
    const geometry = await summary.evaluate(element => {
      const main = element.closest("#main-content")!;
      const clipBottom = Math.min(innerHeight, main.getBoundingClientRect().bottom);
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        clipBottom, textBottom: Math.max(...[...range.getClientRects()].map(rect => rect.bottom)),
        scrollTop: main.scrollTop, over: main.scrollHeight - main.clientHeight,
      };
    });
    expect(geometry.textBottom).toBeLessThanOrEqual(geometry.clipBottom);
    expect(geometry.scrollTop).toBe(0);
    expect(geometry.over).toBeLessThanOrEqual(1);
    await info.attach("paper-bass-resume-recorded-week", { body: JSON.stringify({ ...geometry, ratios }), contentType: "application/json" });
    await page.screenshot({ path: info.outputPath("paper-bass-resume-recorded-week.png") });

    for (const [mode, label] of modeLabels) {
      const card = home.locator(`[data-testid="bass-home-card"][data-mode="${mode}"]`);
      await expect(card).toBeInViewport({ ratio: 1 });
      await card.click();
      const back = page.getByRole("button", { name: "‹ Bass Practice", exact: true });
      await expect(back).toBeVisible();
      await expect(page.locator(".bass-mode-name")).toHaveText(label);
      await back.click();
      await expect(home).toBeVisible();
    }
    await resume.click();
    await expect(page.getByTestId("bassline-echo-view")).toHaveAttribute("data-stage-step", "0");
    expect(await read()).toBe(enteredBytes);
  });
}
