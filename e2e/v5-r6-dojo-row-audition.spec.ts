import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { installDojoPianoProbe, pianoNotes } from "./helpers/dojoPianoProbe";
import { openDojo, selectDojoCategory } from "./helpers/p12";

type RawProgression = { id: string; events: { expectedPitches: number[]; struck: { pitch: number }[] }[] };
const read = (name: string) => (JSON.parse(readFileSync(new URL(`../src/domain/chordDojo/${name}.json`, import.meta.url), "utf8")) as {
  progressions: RawProgression[];
}).progressions;
const jazz = read("jazzProgressions");
const originals = read("originalPractice");
const sameNotes = (notes: number[]) => [...notes].sort((a,b)=>a-b);
const open = async (page: Page, skin: string, width: number) => {
  await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
  await page.addInitScript(skin => localStorage.setItem("loop-vault:app-skin:v1",skin), skin);
  await installDojoPianoProbe(page);
  await openDojo(page,"no-midi");
};
const listen = (row: Locator) => row.getByTestId("dojo-listen-row");
const state = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(key =>
  /jazz-progressions|original-practice|chord-dojo|dojo-recent/.test(key)).sort()
  .map(key=>[key,localStorage.getItem(key)]));
const verifyFirst = (page: Page, from: number, expected: number[]) =>
  expect.poll(async () => sameNotes((await pianoNotes(page)).slice(from,from+expected.length))).toEqual(sameNotes(expected));

for (const skin of ["moss","paper"]) for (const width of [768,1440]) {
  test(`${skin} ${width}: Jazz rows preview in place, including the selected variant`, async ({page}, info) => {
    await open(page,skin,width);
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await page.getByTestId("dojo-catalogue-category-jazz-progressions").click();
    const shelf=page.locator(".dojo-builtin-page");
    const rows=shelf.locator("[data-jazz-item]");
    await expect(rows).toHaveCount(12);
    await page.screenshot({path:info.outputPath("jazz-shelf.png")});
    await expect(shelf.getByTestId("dojo-listen-row")).toHaveCount(12);
    const initial=await state(page);
    const first=rows.nth(0), second=rows.nth(1), third=rows.nth(2);
    await expect(listen(first)).toHaveAccessibleName("ii–V–I と 6/9 への解決を試聴");
    await listen(first).click();
    await expect(listen(first)).toHaveAttribute("aria-pressed","true");
    await verifyFirst(page,0,jazz[0]!.events[0]!.expectedPitches);
    await page.screenshot({path:info.outputPath("jazz-first-playing.png")});

    await second.getByTestId("jazz-open").focus();
    await page.keyboard.press("Tab");
    await expect(listen(second)).toBeFocused();
    await expect(listen(second)).toHaveCSS("outline-style","solid");
    const from= (await pianoNotes(page)).length;
    await page.keyboard.press("Enter");
    await expect(listen(first)).toHaveAttribute("aria-pressed","false");
    await expect(listen(second)).toHaveAttribute("aria-pressed","true");
    await verifyFirst(page,from,jazz[1]!.events[0]!.expectedPitches);
    await listen(second).click();
    await expect(shelf.locator('[data-testid="dojo-listen-row"][aria-pressed="true"]')).toHaveCount(0);

    const main=third.getByRole("button",{name:"半音階版(主)",exact:true});
    const alt=third.getByRole("button",{name:"通常版",exact:true});
    await expect(main).toHaveAttribute("aria-pressed","true");
    await listen(third).click();
    await expect(listen(third)).toHaveAttribute("aria-pressed","true");
    await alt.click();
    await expect(listen(third)).toHaveAttribute("aria-pressed","false");
    await expect(third).toHaveAttribute("data-jazz-selected","jazz-progressions-003-a");
    const chosen= (await pianoNotes(page)).length;
    await listen(third).click();
    const altChords=jazz.find(p=>p.id==="jazz-progressions-003-a")!.events;
    // The two versions share chord 1. Check chord 2 to prove the selected version supplied the actual notes.
    await verifyFirst(page,chosen+altChords[0]!.expectedPitches.length,altChords[1]!.expectedPitches);
    await expect(listen(third)).toHaveAttribute("aria-pressed","false",{timeout:15_000});
    await expect(shelf).toBeVisible();
    expect(await state(page)).toEqual(initial);

    await listen(third).click();
    await expect(listen(third)).toHaveAttribute("aria-pressed","true");
    await third.getByTestId("jazz-open").click();
    await expect(page.getByTestId("dojo-jazz")).toHaveAttribute("data-jazz-id","jazz-progressions-003-a");
    const stopped=(await pianoNotes(page)).length;
    // The abandoned preview is already warm, but must not schedule its remaining notes from practice.
    await page.waitForTimeout(2400);
    expect((await pianoNotes(page)).length).toBe(stopped);
  });

  test(`${skin} ${width}: Original rows preview the chosen key without entering practice`, async ({page}, info) => {
    await open(page,skin,width);
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await page.getByTestId("dojo-catalogue-category-original").click();
    const shelf=page.locator(".dojo-builtin-page");
    const rows=shelf.locator("[data-original]");
    await expect(rows).toHaveCount(originals.length);
    await page.screenshot({path:info.outputPath("original-shelf.png")});
    await expect(shelf.getByTestId("dojo-listen-row")).toHaveCount(originals.length);
    const initial=await state(page);
    const first=rows.nth(0), second=rows.nth(1);
    await listen(first).click();
    await expect(listen(first)).toHaveAttribute("aria-pressed","true");
    await verifyFirst(page,0,originals[0]!.events[0]!.struck.map(note=>note.pitch));
    const key=first.getByRole("combobox");
    await key.selectOption("1");
    await expect(listen(first)).toHaveAttribute("aria-pressed","false");
    const shifted=(await pianoNotes(page)).length;
    await first.locator(".dojo-card-primary").focus();
    await page.keyboard.press("Tab");
    await expect(listen(first)).toBeFocused();
    await page.keyboard.press("Enter");
    await verifyFirst(page,shifted,originals[0]!.events[0]!.struck.map(note=>note.pitch+1));
    await page.screenshot({path:info.outputPath("original-shifted-playing.png")});

    const from=(await pianoNotes(page)).length;
    await listen(second).click();
    await expect(listen(first)).toHaveAttribute("aria-pressed","false");
    await expect(listen(second)).toHaveAttribute("aria-pressed","true");
    await verifyFirst(page,from,originals[1]!.events[0]!.struck.map(note=>note.pitch));
    await listen(second).click();
    await expect(listen(second)).toHaveAttribute("aria-pressed","false");
    await expect(shelf).toBeVisible();
    expect(await state(page)).toEqual(initial);
    await first.locator(".dojo-card-primary").click();
    await expect(page.getByTestId("dojo-original")).toHaveAttribute("data-original-key","1");
  });
}

test("Standard embedded shelves cancel a pending audition when changing category", async ({page}) => {
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  let requested=false;
  await page.route(/\/(A0|C[1-7])(?:-[^/]+)?\.mp3(?:\?|$)/,async route=>{
    requested=true;
    await gate;
    await route.continue();
  });
  await open(page,"paper",768);
  await page.getByRole("button",{name:"定番の進行",exact:true}).click();
  await selectDojoCategory(page,"jazz-progressions");
  const list=page.locator(".dojo-builtin-page");
  const original=list.getByTestId("dojo-catalogue-category-original");
  const speaker=list.getByTestId("dojo-listen-row").first();
  try {
    await speaker.click();
    await expect(speaker).toHaveAttribute("aria-pressed","true");
    await expect.poll(()=>requested).toBe(true);
    await original.click();
    await expect(original).toHaveAttribute("aria-pressed","true");
    await expect(list.locator('[data-testid="dojo-listen-row"][aria-pressed="true"]')).toHaveCount(0);
  } finally { release(); }
  await page.waitForTimeout(900);
  expect(await pianoNotes(page)).toEqual([]);
  await speaker.click();
  await verifyFirst(page,0,originals[0]!.events[0]!.struck.map(note=>note.pitch));
  await selectDojoCategory(page,"basics");
  await expect(list.getByTestId("dojo-listen-row")).toHaveCount(0);
});
