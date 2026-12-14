import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-duplicate-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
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

describe("device android target selection", () => {
  test("one serial listed twice is one attached device, two distinct serials still need --target", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const flags = { app: undefined, host: undefined, port: "5173", https: false, ios: false, android: true, target: undefined, "dry-run": true };
      const duplicated = await runDeviceWith({ flags }, ctx, makeOps(["emulator-5554", "emulator-5554"]));
      expect(duplicated.ok).toBe(true);
      const distinct = await runDeviceWith({ flags }, ctx, makeOps(["emulator-5554", "emulator-5556"]));
      expect(distinct.ok).toBe(false);
      if (!distinct.ok) expect(distinct.message).toContain("--target");
    } finally {
      ws.cleanup();
    }
  });
});
