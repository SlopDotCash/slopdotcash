import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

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

describe("device host with a root dot", () => {
  test("a trailing-dot loopback host binds as loopback and a trailing-dot name is a host", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-dot-"));
    try {
      fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      const flags = (host: string) => ({ app: undefined, host, port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true });
      for (const host of ["localhost.", "127.0.0.1."]) {
        const result = await runDeviceWith({ flags: flags(host) }, ctx, ops);
        expect(result.ok).toBe(true);
        expect(result.data).toMatchObject({ networkUrls: [] });
        expect(result.data).not.toHaveProperty("exposureWarning");
      }
      const named = await runDeviceWith({ flags: flags("example.com.") }, ctx, ops);
      expect(named.ok).toBe(true);
      const bad = await runDeviceWith({ flags: flags("example.com..") }, ctx, ops);
      expect(bad.ok).toBe(false);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
