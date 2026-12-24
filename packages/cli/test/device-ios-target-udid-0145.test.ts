import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

const ops: DeviceOps = {
  platform: "darwin",
  lanAddresses: () => [],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
  adbReverse: () => ({ ok: true }),
  openAndroidUrl: () => ({ ok: true }),
  openIosUrl: () => ({ ok: true }),
  startServer: () => Promise.resolve({ ok: true, port: 5173 }),
};
const ctx: CliContext = {
  rootDir: "/nonexistent-slop-cli-ios-target",
  cwd: "/nonexistent-slop-cli-ios-target",
  json: true,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};
const flagsFor = (target: string): DeviceFlags => ({
  app: undefined,
  host: undefined,
  port: undefined,
  https: false,
  ios: true,
  android: false,
  target,
  "dry-run": true,
});

describe("device iOS simulator target validation", () => {
  test("rejects 36-character targets that are not UDID-shaped", async () => {
    for (const target of [
      "0123456789abcdef0123456789abcdef0123",
      "01234567-89ab-cdef-0123-456789abcde-",
      "01234567-89ab-cdef-01234-56789abcde",
    ]) {
      const result = await runDeviceWith({ flags: flagsFor(target) }, ctx, ops);
      expect(result).toEqual({
        ok: false,
        message: `Invalid iOS Simulator target "${target}". Expected "booted" or a simulator UDID.`,
        exitCode: 2,
      });
    }
  });

  test("still accepts booted and a canonical UDID past target validation", async () => {
    for (const target of ["booted", "01234567-89AB-CDEF-0123-456789ABCDEF"]) {
      const result = await runDeviceWith({ flags: flagsFor(target) }, ctx, ops);
      // Target validation passes; the run then fails only on the missing app dir.
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).not.toContain("Invalid iOS Simulator target");
    }
  });
});
