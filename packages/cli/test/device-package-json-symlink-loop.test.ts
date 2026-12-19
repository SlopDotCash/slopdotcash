import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

describe("device package.json symlink loop", () => {
  test("refuses a package.json that is a directory or a symlink loop with the same message", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-package-json-loop-"));
    try {
      const manifest = path.join(rootDir, "apps", "app", "package.json");
      fs.mkdirSync(manifest, { recursive: true });
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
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
      const flags = { app: undefined, host: undefined, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true };
      const directory = await runDeviceWith({ flags }, ctx, ops);
      expect(directory.ok).toBe(false);
      if (!directory.ok) expect(directory.message).toContain("No package.json found");
      fs.rmSync(manifest, { recursive: true, force: true });
      fs.symlinkSync("package.json", manifest);
      const loop = await runDeviceWith({ flags }, ctx, ops);
      expect(loop.ok).toBe(false);
      if (!loop.ok) expect(loop.message).toContain("No package.json found");
      fs.rmSync(manifest, { force: true });
      fs.writeFileSync(manifest, "{}");
      const accepted = await runDeviceWith({ flags }, ctx, ops);
      expect(accepted.ok).toBe(true);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
