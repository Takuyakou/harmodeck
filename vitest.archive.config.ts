import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

/**
 * P26 B1: the archive side of the test base. `npm test`, `test:fast`, `test:full`
 * and `test:full:all` skip these files (see the exclude list in `vite.config.ts`);
 * `npm run test:archive` runs them here so the retired evaluation tooling and the
 * shadow research stay executable without slowing the regression gate.
 */
const packageMetadata = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_"],
  define: {
    __LOOP_VAULT_VERSION__: JSON.stringify(packageMetadata.version),
    __LOOP_VAULT_BUILD_COMMIT__: JSON.stringify("archive"),
    __LOOP_VAULT_BUILD_DATE__: JSON.stringify("archive"),
  },
  test: {
    include: [
      "scripts/archive/**/*.test.ts",
      "scripts/p521/**/*.test.ts",
      "scripts/p5211/**/*.test.ts",
      "scripts/p524/shadowEvidence.test.ts",
      "scripts/p524/fragmentConsolidatorSafety.test.ts",
      "scripts/p524/fragmentConsolidatorScale.test.ts",
      "scripts/p526/stage02*.test.ts",
      "scripts/phase47/bassCompanionCorpus.test.ts",
    ],
    exclude: ["e2e/**", "node_modules/**", "dist/**", ".local-evaluation/**", ".codex-staging/**"],
    testTimeout: 30_000,
  },
});
