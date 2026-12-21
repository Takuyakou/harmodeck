import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";
import { isDebugBuild } from "./src/security/buildFlags";

const packageMetadata = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  plugins: [react(), buildIdentity()],
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_ENV_"],
  define: {
    __LOOP_VAULT_VERSION__: JSON.stringify(packageMetadata.version),
    __LOOP_VAULT_BUILD_COMMIT__: JSON.stringify(buildCommit()),
    __LOOP_VAULT_BUILD_DATE__: JSON.stringify(
      process.env.VITE_BUILD_DATE ?? new Date().toISOString(),
    ),
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target:
      process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    // V434-R1 M-25-1: only the exact debug values turn minification off; "0"/"false" are not debug.
    minify: isDebugBuild(process.env.TAURI_ENV_DEBUG) ? false : "oxc",
    cssMinify: isDebugBuild(process.env.TAURI_ENV_DEBUG) ? false : "esbuild",
    sourcemap: isDebugBuild(process.env.TAURI_ENV_DEBUG),
  },
  test: {
    exclude: [
      "e2e/**",
      "node_modules/**",
      "dist/**",
      ".local-evaluation/**",
      ".codex-staging/**",
      // Nested checkouts run their own suites against their own sources.
      ".worktrees/**",
      ".claude/worktrees/**",
      // P26 B1: retired evaluation tooling and shadow research run only through `npm run test:archive`
      // (see vitest.archive.config.ts); the default gate keeps the product contract tests.
      "scripts/archive/**",
      "scripts/p521/**/*.test.ts",
      "scripts/p5211/**/*.test.ts",
      "scripts/p524/shadowEvidence.test.ts",
      "scripts/p524/fragmentConsolidatorSafety.test.ts",
      "scripts/p524/fragmentConsolidatorScale.test.ts",
      "scripts/p526/stage02*.test.ts",
      "scripts/phase47/bassCompanionCorpus.test.ts",
    ],
  },
});

function buildCommit(): string {
  if (process.env.VITE_BUILD_COMMIT) {
    return process.env.VITE_BUILD_COMMIT.slice(0, 8);
  }
  try {
    return execFileSync("git", ["rev-parse", "--short=8", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

/**
 * V432-R: `dist/build-info.json` says which commit the bundle was built from and whether it is the test fixture.
 * The runners compare it with HEAD before the first test (scripts/build-identity.mjs), so a `dist/` left over from
 * an earlier round cannot be tested as if it were this one.
 */
function buildIdentity(): Plugin {
  return {
    name: "lv-build-identity",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "build-info.json",
        source: JSON.stringify({
          commit: buildCommit(),
          builtAt: process.env.VITE_BUILD_DATE ?? new Date().toISOString(),
          fixture: process.env.VITE_P527_E2E_FIXTURE === "1",
        }),
      });
    },
  };
}
