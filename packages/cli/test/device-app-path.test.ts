import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

const flags: DeviceFlags = {
  app: "..foo-app",
  host: "127.0.0.1",
  port: "5173",
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": true,
};

describe("device app path validation", () => {
  test("serves an in-workspace app whose directory name starts with two dots", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-dotdot-"));
    try {
      const appDir = path.join(rootDir, "..foo-app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/dotdot-app" }));
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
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

      const result = await runDeviceWith({ flags }, ctx, ops);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data).toMatchObject({ app: "..foo-app" });
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});

describe("device reuse command app path quoting", () => {
  test("quotes an app path with spaces so the printed command runs as written", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-space-"));
    try {
      const appDir = path.join(rootDir, "my app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/space-app" }));
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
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

      const result = await runDeviceWith({ flags: { ...flags, app: "my app" } }, ctx, ops);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toMatchObject({
          commands: ["pnpm cli device --android --app 'my app' --port 5173"],
        });
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
