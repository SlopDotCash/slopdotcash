import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps, type DeviceSummary } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-padded-host-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "padded-host-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

const ops: DeviceOps = {
  platform: "linux",
  lanAddresses: () => [],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
  adbReverse: () => ({ ok: true }),
  openAndroidUrl: () => ({ ok: true }),
  openIosUrl: () => ({ ok: true }),
  startServer: ({ port }) => Promise.resolve({ ok: true, port }),
};

function flags(host: string): DeviceFlags {
  return {
    app: undefined,
    host,
    port: "5173",
    https: false,
    ios: false,
    android: false,
    target: undefined,
    "dry-run": true,
  };
}

describe("device padded --host", () => {
  test("binds the host a padded --host names", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const result = await runDeviceWith({ flags: flags(" 127.0.0.1 ") }, ctx, ops);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect((result.data as DeviceSummary).host).toBe("127.0.0.1");
      }
    } finally {
      ws.cleanup();
    }
  });

  test("still refuses a host that is invalid once trimmed", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const result = await runDeviceWith({ flags: flags(" -bad-host ") }, ctx, ops);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.exitCode).toBe(2);
        expect(result.message).toContain('Invalid host "-bad-host"');
      }
    } finally {
      ws.cleanup();
    }
  });
});
