import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

describe("device package.json directory", () => {
  test("refuses an app whose package.json is a directory", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-package-json-dir-"));
    try {
      fs.mkdirSync(path.join(rootDir, "apps", "app", "package.json"), { recursive: true });
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };
      const flags = { app: undefined, host: undefined, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true };
      const refused = await runDeviceWith({ flags }, ctx, ops);
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.message).toContain("No package.json found");
      fs.rmSync(path.join(rootDir, "apps", "app", "package.json"), { recursive: true, force: true });
      fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), "{}");
      const accepted = await runDeviceWith({ flags }, ctx, ops);
      expect(accepted.ok).toBe(true);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
