import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

describe("device padded flag values", () => {
  test("trims padded port, host, and app values instead of refusing them", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-padded-"));
    try {
      const appDir = path.join(rootDir, "apps", "app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
      const flags: DeviceFlags = {
        app: " apps/app ",
        host: " 127.0.0.1 ",
        port: " 5173 ",
        https: false,
        ios: false,
        android: false,
        target: undefined,
        "dry-run": true,
      };
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };
      expect((await runDeviceWith({ flags, positionals: [] }, ctx, ops)).ok).toBe(true);
      const invalid = await runDeviceWith({ flags: { ...flags, port: " 51x " }, positionals: [] }, ctx, ops);
      expect(invalid.ok).toBe(false);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
