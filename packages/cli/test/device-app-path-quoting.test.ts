import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeOps(): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => ["192.168.1.42"],
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => [],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
  };
}

describe("device reuse commands", () => {
  test("quotes an app path containing spaces in the reuse command", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-quote-"));
    try {
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      for (const app of ["apps/my app", "apps/app"]) {
        fs.mkdirSync(path.join(rootDir, app), { recursive: true });
        fs.writeFileSync(path.join(rootDir, app, "package.json"), JSON.stringify({ name: "@repo/app" }));
      }
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const flags = {
        app: "apps/my app",
        host: "127.0.0.1",
        port: undefined,
        https: false,
        ios: false,
        android: false,
        target: undefined,
        "dry-run": true,
      };
      const spaced = await runDeviceWith({ flags, positionals: [] }, ctx, makeOps());
      expect(spaced.ok).toBe(true);
      if (spaced.ok) {
        const data = spaced.data as { readonly commands: readonly string[] };
        expect(data.commands).toEqual(["pnpm cli device --android --app 'apps/my app' --port 5173"]);
      }
      const plain = await runDeviceWith({ flags: { ...flags, app: "apps/app" }, positionals: [] }, ctx, makeOps());
      expect(plain.ok).toBe(true);
      if (plain.ok) {
        const data = plain.data as { readonly commands: readonly string[] };
        expect(data.commands).toEqual(["pnpm cli device --android --port 5173"]);
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
