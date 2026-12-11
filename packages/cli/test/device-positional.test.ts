import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import { commands, runCli, type CliContext, type CliIo } from "../src/index.ts";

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

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-positional-"));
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

describe("device positional argument validation", () => {
  test("refuses a positional app directory instead of serving the default app", async () => {
    const ws = makeWorkspace();
    try {
      let probed = false;
      let started = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => {
          probed = true;
          return Promise.resolve(undefined);
        },
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started = true;
          return Promise.resolve({ ok: true, port });
        },
      };

      expect(await runDeviceWith({ flags, positionals: ["apps/other"] }, makeCtx(ws.rootDir), ops)).toEqual({
        ok: false,
        message: 'Unexpected positional argument "apps/other". Pass --app <dir> instead.',
        exitCode: 2,
      });
      expect(probed).toBe(false);
      expect(started).toBe(false);

      const control = await runDeviceWith({ flags, positionals: [] }, makeCtx(ws.rootDir), ops);
      expect(control.ok).toBe(true);
    } finally {
      ws.cleanup();
    }
  });

  test("the registered command refuses a positional before starting anything", async () => {
    const ws = makeWorkspace();
    try {
      const stdout: string[] = [];
      const io: CliIo = {
        writeOut: (text) => {
          stdout.push(text);
        },
        writeErr: () => undefined,
      };
      expect(
        await runCli({
          argv: ["device", "apps/other", "--json"],
          commands,
          rootDir: ws.rootDir,
          cwd: ws.rootDir,
          io,
        }),
      ).toBe(2);
      expect(JSON.parse(stdout.join("")) as unknown).toEqual({
        ok: false,
        command: "device",
        error: 'Unexpected positional argument "apps/other". Pass --app <dir> instead.',
      });
    } finally {
      ws.cleanup();
    }
  });
});
