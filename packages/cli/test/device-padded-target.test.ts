import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-target-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "target-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

function makeOps(overrides: Partial<DeviceOps> = {}): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => ["192.168.1.42"],
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => ["emulator-5554"],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
    ...overrides,
  };
}

const baseFlags: DeviceFlags = {
  app: undefined,
  host: undefined,
  port: "5173",
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": true,
};

describe("device padded --target", () => {
  test("selects the Android and iOS targets a padded --target names, and still refuses a blank one", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const android = await runDeviceWith(
        { flags: { ...baseFlags, android: true, target: "  emulator-5554  " } },
        ctx,
        makeOps(),
      );
      expect(android.ok).toBe(true);
      expect(android.data).toMatchObject({ target: "emulator-5554" });

      const ios = await runDeviceWith(
        { flags: { ...baseFlags, ios: true, target: "  booted  " } },
        ctx,
        makeOps({ platform: "darwin" }),
      );
      expect(ios.ok).toBe(true);
      expect(ios.data).toMatchObject({ target: "booted" });

      const blank = await runDeviceWith(
        { flags: { ...baseFlags, android: true, target: "   " } },
        ctx,
        makeOps(),
      );
      expect(blank.ok).toBe(false);
      if (!blank.ok) expect(blank.exitCode).toBe(2);
    } finally {
      ws.cleanup();
    }
  });
});
