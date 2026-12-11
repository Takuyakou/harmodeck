import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * V433 B1: the Voicing Loop lowers only the cards whose chord would pass 0.9 before the soft clip. Its estimate adds
 * up the decoded samples of each card's notes and of the release tails before it. Here each card of the author's 12 (`v431m-video`) and of the default progression is played offline through
 * the app's own instrument, at several points of the electric piano's pan LFO, at 80, 120 and 160 BPM: the estimate is
 * never below what is played, and with the card's level nothing passes 0.9. The levels go to `p89-generated/v433-run/`.
 */

interface Strike { readonly atSeconds: number; readonly notes: readonly number[]; readonly estimate: number; readonly level: number }
interface PeakRow { readonly strike: number; readonly played: number; readonly playedLeveled: number }

declare global {
  interface Window {
    __lvVoicingCardPeaks?: (sound: string, strikes: readonly Strike[], loopSeconds: number) => Promise<PeakRow[]>;
    __lvVoicingCardLevels?: () => { loopSeconds: number; strikes: Strike[] } | undefined;
  }
}

const SCENES = [
  { name: "many-common", query: "/?p527Status=v431m-video&vl14probe=1" },
  { name: "few-common", query: "/?vl14probe=1" },
] as const;

async function openVoicing(page: Page, query: string, sound: string, bpm: number): Promise<void> {
  await page.addInitScript(({ sound: value, bpm: tempo }) => {
    localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: value }));
    localStorage.setItem("loop-vault:global-bpm:v1", JSON.stringify({ version: 1, bpm: tempo }));
  }, { sound, bpm });
  await page.goto(query);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event").first()).toBeVisible();
}

for (const sound of ["electric-piano", "piano"] as const) {
  for (const scene of SCENES) {
    for (const bpm of [80, 120, 160]) {
      test(`V433 B1 ${sound} ${scene.name} ${bpm} BPM: the estimate is never below the played peak`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await openVoicing(page, scene.query, sound, bpm);
        const primary = page.getByTestId("voicing-loop-transport-primary");
        await primary.getByRole("button", { name: /開始|再開/ }).click();
        await expect.poll(() => page.evaluate(() => window.__lvVoicingCardLevels?.()?.strikes.length ?? 0)).toBeGreaterThan(0);
        const levels = (await page.evaluate(() => window.__lvVoicingCardLevels!()))!;
        await primary.getByRole("button", { name: "停止", exact: true }).click();
        const rows = await page.evaluate(({ sound: value, strikes, loopSeconds }) =>
          window.__lvVoicingCardPeaks!(value, strikes, loopSeconds), { sound, strikes: levels.strikes, loopSeconds: levels.loopSeconds });
        mkdirSync("p89-generated/v433-run", { recursive: true });
        const table = rows.map((row) => ({ ...row, ...levels.strikes[row.strike]! }));
        writeFileSync(`p89-generated/v433-run/b1-card-levels-${sound}-${scene.name}-${bpm}.json`, JSON.stringify(table));
        console.log(`V433 B1 ${sound}/${scene.name}/${bpm} ${JSON.stringify(table.map((row) => ({
          card: row.strike + 1, estimate: Number(row.estimate.toFixed(3)), played: Number(row.played.toFixed(3)),
          db: Number((20 * Math.log10(row.level)).toFixed(2)),
        })))}`);
        for (const row of table) {
          expect(row.estimate, `card ${row.strike + 1}: the estimate is not below the played peak`).toBeGreaterThanOrEqual(row.played);
          expect(row.playedLeveled, `card ${row.strike + 1}: at its level, the card stays at or under 0.9`).toBeLessThanOrEqual(0.9);
          if (row.estimate <= 0.9) expect(row.level, `card ${row.strike + 1}: a card under 0.9 keeps its level`).toBe(1);
        }
      });
    }
  }
}
