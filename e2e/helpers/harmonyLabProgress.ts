import { expect, type Page } from "@playwright/test";

export async function openHarmonyWarmupProgress(page: Page, kind: "cof" | "tt" | "lp") {
  const suffix = kind === "cof" ? "cof" : kind === "tt" ? "ten-triads" : "loop24";
  const toggle = page.getByTestId(`harmony-lab-map-${suffix}-progress`);
  const disclosure = toggle.locator("..");
  if (await disclosure.getAttribute("open") === null) await toggle.click();
  await expect(disclosure).toHaveAttribute("open", "");
}
