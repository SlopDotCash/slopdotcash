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
  target: "emulator-5556",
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

describe("device --target platform validation", () => {
  test("refuses --target without --ios or --android instead of ignoring it", async () => {
    const ws = makeWorkspace();
    try {
      let probed = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => {
          probed = true;
          return Promise.resolve(undefined);
        },
        listAndroidDevices: () => ["emulator-5556"],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };

      expect(await runDeviceWith({ flags, positionals: [] }, makeCtx(ws.rootDir), ops)).toEqual({
        ok: false,
        message: "--target only takes effect with --ios or --android.",
        exitCode: 2,
      });
      expect(probed).toBe(false);

      const control = await runDeviceWith(
        { flags: { ...flags, android: true }, positionals: [] },
        makeCtx(ws.rootDir),
        ops,
      );
      expect(control.ok).toBe(true);
    } finally {
      ws.cleanup();
    }
  });

  test("the registered command refuses a platform-less --target", async () => {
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
          argv: ["device", "--target", "emulator-5556", "--dry-run", "--json"],
          commands,
          rootDir: ws.rootDir,
          cwd: ws.rootDir,
          io,
        }),
      ).toBe(2);
      expect(JSON.parse(stdout.join("")) as unknown).toEqual({
        ok: false,
        command: "device",
        error: "--target only takes effect with --ios or --android.",
      });
    } finally {
      ws.cleanup();
    }
  });
});
