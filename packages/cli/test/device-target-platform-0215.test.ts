import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

const ctx: CliContext = {
  rootDir: "/nonexistent-slop-cli-device-target",
  cwd: "/nonexistent-slop-cli-device-target",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};
const flagsFor = (https: boolean): DeviceFlags => ({
  app: undefined,
  host: undefined,
  port: undefined,
  https,
  ios: false,
  android: false,
  target: "emulator-5554",
  "dry-run": false,
});

describe("device --target without a platform flag", () => {
  test("is rejected before any device is touched", async () => {
    for (const https of [false, true]) {
      const reversed: string[] = [];
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => ["emulator-5554", "pixel-1"],
        adbReverse: (serial) => {
          reversed.push(serial);
          return { ok: true };
        },
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: () => Promise.resolve({ ok: true, port: 5173 }),
      };
      const result = await runDeviceWith({ flags: flagsFor(https) }, ctx, ops);
      expect(result).toEqual({
        ok: false,
        message: "--target requires --ios or --android.",
        exitCode: 2,
      });
      expect(reversed).toEqual([]);
    }
  });
});
