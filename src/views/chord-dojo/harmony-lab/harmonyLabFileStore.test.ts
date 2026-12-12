// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { HarmonyLabRepository } from "../../../domain/harmonyLab/records";
import { emptyHarmonyLabFile } from "../../../domain/harmonyLab/types";
import { harmonyLabSnapshot, preloadHarmonyLabFile, refreshHarmonyLabFile, resetHarmonyLabFileForTests, setHarmonyLabFile } from "./harmonyLabFileStore";

afterEach(() => { vi.restoreAllMocks(); resetHarmonyLabFileForTests(); });

it("shares the preload and publishes only changed records, including restored revisions", async () => {
  const file = emptyHarmonyLabFile();
  const load = vi.spyOn(HarmonyLabRepository.prototype, "load").mockResolvedValue(file);
  await Promise.all([preloadHarmonyLabFile(), preloadHarmonyLabFile()]);
  const original = harmonyLabSnapshot();
  await preloadHarmonyLabFile();
  expect(load).toHaveBeenCalledTimes(1);
  load.mockResolvedValue(structuredClone(file));
  await refreshHarmonyLabFile();
  expect(harmonyLabSnapshot()).toBe(original);
  load.mockResolvedValue({ ...file, tenTriadKeys: { "0": { count: 3 } } });
  await refreshHarmonyLabFile();
  expect(harmonyLabSnapshot().file?.tenTriadKeys["0"]?.count).toBe(3);
});

it("keeps a newer save when an earlier read finishes", async () => {
  vi.spyOn(HarmonyLabRepository.prototype, "load").mockResolvedValue(emptyHarmonyLabFile());
  const pending = refreshHarmonyLabFile();
  setHarmonyLabFile({ ...emptyHarmonyLabFile(), revision: 3 });
  await pending;
  expect(harmonyLabSnapshot().file?.revision).toBe(3);
});
