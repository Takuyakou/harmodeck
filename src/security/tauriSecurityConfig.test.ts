import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8")) as Record<string, unknown>;
}

describe("Tauri security configuration", () => {
  it("enables a restrictive CSP without remote wildcard sources", () => {
    const config = readJson("src-tauri/tauri.conf.json") as {
      app: { security: { csp: string } };
    };
    const csp = config.app.security.csp;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).not.toContain("script-src 'self' blob:");
    expect(csp).not.toContain("https:");
    expect(csp).not.toContain("*;");
  });

  it("review #7: keeps the dev server (localhost:1420) out of the production CSP and only in devCsp", () => {
    const config = readJson("src-tauri/tauri.conf.json") as {
      app: { security: { csp: string; devCsp?: string } };
    };
    const { csp, devCsp } = config.app.security;
    expect(csp).not.toMatch(/localhost:1420/);
    expect(devCsp).toContain("http://localhost:1420");
    expect(devCsp).toContain("ws://localhost:1420");
    // The dev policy differs only by the dev server, so `tauri dev` stays as strict as the build.
    expect(devCsp?.replace(/ (?:http|ws):\/\/localhost:1420/g, "")).toBe(csp);
  });

  it("review #30: hands the web side only VITE_ and TAURI_ENV_ variables, never other TAURI_ ones", () => {
    // Read as text: vite.config.ts belongs to tsconfig.node.json, so the app's tsc cannot import it.
    const viteConfig = readFileSync(resolve(process.cwd(), "vite.config.ts"), "utf8");
    expect(viteConfig.match(/envPrefix: .+,/g)).toEqual(['envPrefix: ["VITE_", "TAURI_ENV_"],']);
  });

  it("removes default plugin grants and broad personal-folder scopes", () => {
    const capability = readJson("src-tauri/capabilities/default.json") as {
      permissions: Array<string | { identifier: string; allow: Array<{ path: string }> }>;
    };
    const stringPermissions = capability.permissions.filter(
      (permission): permission is string => typeof permission === "string",
    );
    for (const permission of ["fs:default","dialog:default","opener:default","opener:allow-open-path","opener:allow-reveal-item-in-dir"]) {
      expect(stringPermissions).not.toContain(permission);
    }
    expect(capability.permissions.filter(p=>typeof p==="object" && p.identifier.startsWith("opener:"))).toEqual([{
      identifier:"opener:allow-open-path", allow:[{path:"$APPDATA/loopvault/evaluation"}],
    }]);
    const scopes = capability.permissions
      .filter((permission): permission is { identifier: string; allow: Array<{ path: string }> } => (
        typeof permission === "object" && permission.identifier === "fs:scope"
      ))
      .flatMap(({ allow }) => allow.map(({ path }) => path));
    expect(scopes.every((path) => path.startsWith("$APPDATA/"))).toBe(true);
    expect(scopes.join("\n")).not.toMatch(/\$(AUDIO|DESKTOP|DOCUMENT|DOWNLOAD)/);
  });
});
