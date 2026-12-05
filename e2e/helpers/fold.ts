import { expect, type Page } from "@playwright/test";

/** V420-UI-3: open a folded section and wait until its drawer has finished coming in. */
export async function openFold(page: Page, toggleTestId: string): Promise<void> {
  const toggle = page.getByTestId(toggleTestId);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('.lv-fold-drawer[data-presence="enter"]')).toHaveCount(0);
}
