import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): string {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-dup-"));
  fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
  fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
  return rootDir;
}

function makeOps(devices: readonly string[]): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => [],
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => devices,
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
  };
}

const flags = {
  app: undefined,
  host: undefined,
  port: undefined,
  https: false,
  ios: false,
  android: true,
  target: undefined,
  "dry-run": true,
} as const;

describe("device duplicate Android serials", () => {
  test("treats one serial reported twice as one attached device", async () => {
    const rootDir = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const result = await runDeviceWith({ flags, positionals: [] }, ctx, makeOps(["emulator-5554", "emulator-5554"]));
      expect(result.ok).toBe(true);
      if (result.ok) expect((result.data as { readonly target?: string }).target).toBe("emulator-5554");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  test("still refuses two distinct attached devices without a target", async () => {
    const rootDir = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const result = await runDeviceWith({ flags, positionals: [] }, ctx, makeOps(["emulator-5554", "emulator-5556"]));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain("Multiple Android devices attached");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
