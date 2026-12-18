import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps, type DeviceSummary } from "../src/commands/device.ts";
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

describe("device padded --port", () => {
  test("serves on the port a padded --port names", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-padded-port-"));
    try {
      const appDir = path.join(rootDir, "apps", "app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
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

      const padded = await runDeviceWith({ flags: { ...flags, port: " 5174 " }, positionals: [] }, ctx, ops);
      expect(padded.ok).toBe(true);
      expect((padded.data as DeviceSummary).port).toBe(5174);
      expect((padded.data as DeviceSummary).localUrl).toBe("http://127.0.0.1:5174/");

      const control = await runDeviceWith({ flags: { ...flags, port: "5173" }, positionals: [] }, ctx, ops);
      expect(control.ok).toBe(true);
      expect((control.data as DeviceSummary).port).toBe(5173);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
