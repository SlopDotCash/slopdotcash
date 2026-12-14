import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

describe("device server reuse", () => {
  test("a probed app dir reported through a symlink alias is reused, not restarted", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-reuse-"));
    try {
      const appDir = path.join(rootDir, "apps", "app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
      const aliasDir = path.join(rootDir, "app-alias");
      fs.symlinkSync(appDir, aliasDir, "dir");
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const flags = {
        app: undefined,
        host: "127.0.0.1",
        port: "5173",
        https: false,
        ios: false,
        android: false,
        target: undefined,
        "dry-run": false,
      };
      let starts = 0;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(aliasDir),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          starts += 1;
          return Promise.resolve({ ok: true, port });
        },
      };
      const reused = await runDeviceWith({ flags }, ctx, ops);
      expect(reused.ok).toBe(true);
      expect(reused.data).toMatchObject({ reused: true });
      expect(starts).toBe(0);

      const other = await runDeviceWith(
        { flags },
        ctx,
        { ...ops, probeAppDir: () => Promise.resolve(path.join(rootDir, "apps")) },
      );
      expect(other.ok).toBe(true);
      expect(other.data).toMatchObject({ reused: false });
      expect(starts).toBe(1);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
