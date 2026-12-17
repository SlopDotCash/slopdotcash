import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly appDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-reuse-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, appDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

function makeCtx(rootDir: string): CliContext {
  return {
    rootDir,
    cwd: rootDir,
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

const flags = {
  app: undefined,
  host: "127.0.0.1",
  port: "5173",
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": false,
} as const;

describe("device server reuse through a symlinked app path", () => {
  test("reuses the running server when the probe reports the app through a symbolic link", async () => {
    const ws = makeWorkspace();
    try {
      const linkPath = path.join(ws.rootDir, "app-link");
      fs.symlinkSync(ws.appDir, linkPath);
      let starts = 0;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(linkPath),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          starts += 1;
          return Promise.resolve({ ok: true, port });
        },
      };
      const result = await runDeviceWith({ flags }, makeCtx(ws.rootDir), ops);
      expect(result.ok).toBe(true);
      expect((result.data as { readonly reused: boolean }).reused).toBe(true);
      expect(starts).toBe(0);
    } finally {
      ws.cleanup();
    }
  });

  test("still starts a server when the probe reports a different directory", async () => {
    const ws = makeWorkspace();
    try {
      const otherDir = path.join(ws.rootDir, "apps", "other");
      fs.mkdirSync(otherDir, { recursive: true });
      let starts = 0;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => [],
        probeAppDir: () => Promise.resolve(otherDir),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          starts += 1;
          return Promise.resolve({ ok: true, port });
        },
      };
      const result = await runDeviceWith({ flags }, makeCtx(ws.rootDir), ops);
      expect(result.ok).toBe(true);
      expect((result.data as { readonly reused: boolean }).reused).toBe(false);
      expect(starts).toBe(1);
    } finally {
      ws.cleanup();
    }
  });
});
