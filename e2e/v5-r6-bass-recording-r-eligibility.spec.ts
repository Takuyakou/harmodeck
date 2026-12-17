import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";
import { setTakePlan, stageMicrophone } from "./helpers/bass-stage";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });
const modes = [
  { id: "bassline", stage: "bassline-echo-view", manual: "答えを見る" },
  { id: "degree", stage: "degree-echo-view", manual: "録らずに評価する" },
  { id: "rhythm", stage: "rhythm-echo-view", manual: "録らずに評価する" },
  { id: "root-motion", stage: "root-motion-echo-view", manual: "録らずに評価する" },
] as const;
type Mode = typeof modes[number];
type Rec = { permission: number; capture: number; refuse?: () => void; key?: { trusted: boolean; prevented: boolean } };
const bytes = (page: Page) => page.evaluate(() => [
  "loop-vault:practice-v1:data", "loop-vault:practice-v1:tmp",
  "loop-vault:bass-midi-library-v1:data", "loop-vault:bass-midi-library-v1:tmp",
].map(key => localStorage.getItem(key)));

async function instrument(page: Page, deny: boolean) {
  await page.evaluate(deny => {
    const scope = window as typeof window & { __recordTrace?: Rec };
    const realMedia = navigator.mediaDevices;
    const trace: Rec = { permission: 0, capture: 0 };
    scope.__recordTrace = trace;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async (constraints: MediaStreamConstraints) => {
        if (typeof constraints.audio === "object") trace.capture++;
        else trace.permission++;
        if (deny) return new Promise<MediaStream>((_resolve, reject) => {
          trace.refuse = () => reject(new DOMException("Synthetic permission refusal", "NotAllowedError"));
        });
        return realMedia.getUserMedia(constraints);
      },
      enumerateDevices: async () => [{ kind: "audioinput", deviceId: "qa-silence", label: "合成入力", groupId: "" }],
      addEventListener: realMedia.addEventListener.bind(realMedia),
      removeEventListener: realMedia.removeEventListener.bind(realMedia),
    } });
  }, deny);
}

const stats = (page: Page) => page.evaluate(() => {
  const trace = (window as typeof window & { __recordTrace: Rec }).__recordTrace;
  return { permission: trace.permission, capture: trace.capture };
});

async function pressR(page: Page, prevented: boolean) {
  await page.evaluate(() => {
    const trace = (window as typeof window & { __recordTrace: Rec }).__recordTrace;
    delete trace.key;
    window.addEventListener("keydown", event => {
      if (event.key.toLowerCase() === "r") setTimeout(() => {
        trace.key = { trusted: event.isTrusted, prevented: event.defaultPrevented };
      }, 0);
    }, { once: true, capture: true });
  });
  await page.keyboard.press("r");
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __recordTrace: Rec }).__recordTrace.key))
    .toEqual({ trusted: true, prevented });
}

async function enter(page: Page, mode: Mode, deny: boolean) {
  await openApp(page, "?bassSeed=p23-62&p12=no-midi");
  await instrument(page, deny);
  await page.locator('[data-nav="bass-practice"]').click();
  await page.getByTestId("bass-practice-home").locator(`[data-testid="bass-home-card"][data-mode="${mode.id}"]`).click();
  const stage = page.getByTestId(mode.stage);
  const record = stage.getByTestId(mode.id + "-record");
  await expect(stage).toHaveAttribute("data-stage-step", "0");
  await expect(record).toBeDisabled();
  await expect(record.locator("kbd")).toHaveCount(0);
  await expect(stage.locator(".bp-foot")).not.toContainText("R 録って弾く");
  await pressR(page, false);
  expect(await stats(page)).toEqual({ permission: 0, capture: 0 });
  if (mode.id === "bassline") {
    await page.getByTestId("bassline-conditions").click();
    await page.getByTestId("bassline-progression-select").selectOption("generated");
    await page.getByRole("button", { name: "条件を閉じる", exact: true }).click();
  }
  await stage.getByTestId(mode.id + "-listen").click();
  if (mode.id === "root-motion") {
    const choice = stage.getByRole("group", { name: "答え", exact: true }).getByRole("radio", { name: "下がる", exact: true });
    await choice.click();
    await stage.getByTestId("root-motion-submit").click();
    await expect(stage.getByTestId("root-motion-first-answer")).toBeVisible();
  }
  await expect(record).toBeEnabled({ timeout: 29_000 });
  await expect(record.locator("kbd")).toHaveText("R");
  await expect(stage.locator(".bp-foot")).toContainText("R 録って弾く");
  return { stage, record };
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  for (const mode of modes) {
    test(`Paper ${mode.id}: R follows real recording and silence retry eligibility at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
      test.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
      await stageMicrophone(page);
      const { stage, record } = await enter(page, mode, true);
      const beforeDenied = await bytes(page);
      await record.click();
      await expect.poll(() => stats(page)).toEqual({ permission: 1, capture: 0 });
      await expect(record).toBeDisabled();
      await pressR(page, false);
      expect(await stats(page)).toEqual({ permission: 1, capture: 0 });
      await page.evaluate(() => (window as typeof window & { __recordTrace: Rec }).__recordTrace.refuse?.());

      await expect(stage.getByRole("alert").filter({ hasText: "マイクの使用が許可されませんでした。" })).toBeVisible();
      await expect(stage).toHaveAttribute("data-stage-step", "1");
      await expect(stage.getByRole("button", { name: /もう一度録る/ })).toHaveCount(0);
      await expect(stage.getByText("R もう一度録る", { exact: true })).toHaveCount(0);
      await pressR(page, false);
      expect(await stats(page)).toEqual({ permission: 1, capture: 0 });
      await page.screenshot({ path: info.outputPath("paper-bass-microphone-denied-no-r.png") });
      await stage.getByRole("button", { name: mode.manual, exact: true }).click();
      await expect(stage).toHaveAttribute("data-stage-step", "2");
      await expect(stage.getByRole("button", { name: /録り直す/ })).toHaveCount(0);
      await expect(stage.locator(".bp-foot")).not.toContainText("R 録り直す");
      const ratings = stage.locator("[data-review-rating]");
      if (await ratings.count()) {
        const selfRated = stage.locator('[data-review-rating="good"]');
        await selfRated.click();
        await expect(selfRated).toHaveAttribute("aria-checked", "true");
      }
      expect(await bytes(page)).toEqual(beforeDenied);

      // Re-enter after granting, following the existing recovery path. Nothing can start by itself.
      const granted = (await enter(page, mode, false)).stage;
      const beforeGranted = await bytes(page);
      expect(await stats(page)).toEqual({ permission: 0, capture: 0 });
      const bpm = Number(/(\d+) BPM/u.exec(await granted.locator(".bp-meta").innerText())?.[1]);
      expect(bpm).toBeGreaterThanOrEqual(30);
      await setTakePlan(page, [], bpm);
      const silence = granted.getByRole("alert").filter({ hasText: "音が入っていません。入力の機器とチャンネルを確かめてください" });
      const retry = granted.getByRole("button", { name: "● もう一度録る", exact: true });
      await pressR(page, true);
      await expect.poll(() => stats(page), { timeout: 25_000 }).toEqual({ permission: 1, capture: 1 });
      await expect(silence).toBeVisible({ timeout: 35_000 }); // Actual recorder and silence analysis, not a forced UI status.
      await expect(retry).toBeEnabled();
      await expect(retry.locator("kbd")).toHaveText("R");
      await expect(granted.locator(".bp-foot")).toHaveText("R もう一度録る");
      await page.screenshot({ path: info.outputPath("paper-bass-silent-take-valid-r.png") });
      await pressR(page, true);
      await expect.poll(() => stats(page), { timeout: 25_000 }).toEqual({ permission: 1, capture: 2 });
      await expect(silence).toBeVisible({ timeout: 35_000 });
      await expect(retry).toBeEnabled();
      await retry.click();
      await expect(granted.getByRole("button", { name: "■ 止める", exact: true })).toBeVisible({ timeout: 25_000 });
      await granted.getByRole("button", { name: "■ 止める", exact: true }).click();
      await expect(granted.getByTestId(mode.id + "-record")).toBeEnabled();
      expect(await bytes(page)).toEqual(beforeGranted);
    });
  }
}
