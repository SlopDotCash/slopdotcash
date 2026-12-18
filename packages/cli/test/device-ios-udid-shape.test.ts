import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-udid-"));
  fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

const ops: DeviceOps = {
  platform: "darwin",
  lanAddresses: () => [],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
  adbReverse: () => ({ ok: true }),
  openAndroidUrl: () => ({ ok: true }),
  openIosUrl: () => ({ ok: true }),
  startServer: ({ port }) => Promise.resolve({ ok: true, port }),
};

function flags(target: string): DeviceFlags {
  return {
    app: undefined,
    host: undefined,
    port: undefined,
    https: false,
    ios: true,
    android: false,
    target,
    "dry-run": true,
  };
}

describe("device iOS target validation", () => {
  test("refuses a 36-character target that is not shaped like a simulator UDID", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const refused = await runDeviceWith({ flags: flags("a".repeat(36)) }, ctx, ops);
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.exitCode).toBe(2);
        expect(refused.message).toContain("Invalid iOS Simulator target");
      }
      const accepted = await runDeviceWith({ flags: flags("123E4567-E89B-12D3-A456-426614174000") }, ctx, ops);
      expect(accepted.ok).toBe(true);
      const booted = await runDeviceWith({ flags: flags("booted") }, ctx, ops);
      expect(booted.ok).toBe(true);
    } finally {
      ws.cleanup();
    }
  });
});
