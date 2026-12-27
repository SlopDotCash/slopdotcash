import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-numeric-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

const ops: DeviceOps = {
  platform: "linux",
  lanAddresses: () => ["192.168.1.42"],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
  adbReverse: () => ({ ok: true }),
  openAndroidUrl: () => ({ ok: true }),
  openIosUrl: () => ({ ok: true }),
  startServer: ({ port }) => Promise.resolve({ ok: true, port }),
};

describe("device --host numeric IPv4 spellings", () => {
  test("refuses non-canonical numeric hosts up front with exit 2", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      for (const host of ["999.999.999.999", "256.0.0.1", "1.2.3.4.5", "0177.0.0.1", "127.1", "0x7f000001", "0x7f.0.0.1", "2130706433"]) {
        const result = await runDeviceWith(
          { flags: { app: undefined, host, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true } },
          ctx,
          ops,
        );
        expect(result.ok, host).toBe(false);
        if (!result.ok) {
          expect(result.exitCode, host).toBe(2);
          expect(result.message, host).toContain("Invalid host");
        }
      }
    } finally {
      ws.cleanup();
    }
  });

  test("still accepts canonical IPv4 and ordinary hostnames", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      for (const host of ["127.0.0.1", "192.168.1.42", "my-mac.local", "123.example.com"]) {
        const result = await runDeviceWith(
          { flags: { app: undefined, host, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true } },
          ctx,
          ops,
        );
        expect(result.ok, host).toBe(true);
      }
    } finally {
      ws.cleanup();
    }
  });
});
