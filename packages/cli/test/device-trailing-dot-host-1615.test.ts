import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-trailing-dot-"));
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
describe("device trailing-dot host", () => {
  test("accepts localhost. and 127.0.0.1. as loopback hosts", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      for (const host of ["localhost.", "127.0.0.1."]) {
        const result = await runDeviceWith(
          { flags: { app: undefined, host, port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
          ctx, ops,
        );
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.data).toMatchObject({ networkUrls: [] });
        if (result.ok) expect(result.data).not.toHaveProperty("exposureWarning");
      }
    } finally { ws.cleanup(); }
  });
  test("still rejects a double trailing dot", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const result = await runDeviceWith(
        { flags: { app: undefined, host: "localhost..", port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
        ctx, ops,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.exitCode).toBe(2);
    } finally { ws.cleanup(); }
  });
});
