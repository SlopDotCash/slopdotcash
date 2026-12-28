import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

function makeWorkspace(): { readonly rootDir: string; readonly appRealPath: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-dry-run-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return {
    rootDir,
    appRealPath: fs.realpathSync(appDir),
    cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }),
  };
}

describe("device dry-run reporting", () => {
  test("a dry run that starts nothing does not report the app as served", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: false,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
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
      let started = 0;
      const makeOps = (existing: string | undefined): DeviceOps => ({
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => Promise.resolve(existing),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started += 1;
          return Promise.resolve({ ok: true, port });
        },
      });

      const planned = await runDeviceWith({ flags }, ctx, makeOps(undefined));
      expect(planned.ok).toBe(true);
      expect(started).toBe(0);
      expect(planned.data).toMatchObject({ reused: false, dryRun: true });
      expect(planned.lines?.[0]).toBe("app: apps/app (dry run)");

      const reused = await runDeviceWith({ flags }, ctx, makeOps(ws.appRealPath));
      expect(reused.ok).toBe(true);
      expect(reused.data).toMatchObject({ reused: true, dryRun: true });
      expect(reused.lines?.[0]).toBe("app: apps/app (reused, dry run)");

      const served = await runDeviceWith({ flags: { ...flags, "dry-run": false } }, ctx, makeOps(undefined));
      expect(served.ok).toBe(true);
      expect(started).toBe(1);
      expect(served.data).toMatchObject({ reused: false, dryRun: false });
      expect(served.lines?.[0]).toBe("app: apps/app (served)");
    } finally {
      ws.cleanup();
    }
  });
});
