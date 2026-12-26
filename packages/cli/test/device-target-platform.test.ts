import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

const flags: DeviceFlags = {
  app: undefined,
  host: "127.0.0.1",
  port: "5173",
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": true,
};

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-target-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

function makeCtx(rootDir: string): CliContext {
  return {
    rootDir,
    cwd: rootDir,
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

describe("device target platform validation", () => {
  test("refuses --target without --ios or --android instead of ignoring it", async () => {
    const ws = makeWorkspace();
    try {
      let probed = false;
      let started = false;
      const reversed: string[] = [];
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => {
          probed = true;
          return Promise.resolve(undefined);
        },
        listAndroidDevices: () => ["emulator-5554", "emulator-5556"],
        adbReverse: (serial) => {
          reversed.push(serial);
          return { ok: true };
        },
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started = true;
          return Promise.resolve({ ok: true, port });
        },
      };

      expect(
        await runDeviceWith(
          { flags: { ...flags, host: undefined, target: "emulator-5556", "dry-run": false }, positionals: [] },
          makeCtx(ws.rootDir),
          ops,
        ),
      ).toEqual({
        ok: false,
        message: "--target only takes effect with --ios or --android.",
        exitCode: 2,
      });
      expect(probed).toBe(false);
      expect(started).toBe(false);
      expect(reversed).toEqual([]);
    } finally {
      ws.cleanup();
    }
  });

  test("still accepts --target with --android or --ios", async () => {
    const ws = makeWorkspace();
    try {
      const ops: DeviceOps = {
        platform: "darwin",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => ["emulator-5556"],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };

      const android = await runDeviceWith(
        { flags: { ...flags, android: true, target: "emulator-5556" }, positionals: [] },
        makeCtx(ws.rootDir),
        ops,
      );
      expect(android.ok).toBe(true);
      if (android.ok) expect(android.data).toMatchObject({ target: "emulator-5556" });

      const ios = await runDeviceWith(
        { flags: { ...flags, ios: true, target: "booted" }, positionals: [] },
        makeCtx(ws.rootDir),
        ops,
      );
      expect(ios.ok).toBe(true);
      if (ios.ok) expect(ios.data).toMatchObject({ target: "booted" });
    } finally {
      ws.cleanup();
    }
  });
});
