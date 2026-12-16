import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

const flags: DeviceFlags = {
  app: undefined,
  host: undefined,
  port: undefined,
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": true,
};

describe("device --target platform validation", () => {
  test("refuses --target without --ios or --android instead of reporting it as chosen", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-target-"));
    try {
      fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      let probed = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => {
          probed = true;
          return Promise.resolve(undefined);
        },
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };

      expect(await runDeviceWith({ flags: { ...flags, target: "emulator-5554" }, positionals: [] }, ctx, ops)).toEqual({
        ok: false,
        message: "--target only takes effect with --ios or --android.",
        exitCode: 2,
      });
      expect(probed).toBe(false);

      const control = await runDeviceWith({ flags, positionals: [] }, ctx, ops);
      expect(control.ok).toBe(true);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
