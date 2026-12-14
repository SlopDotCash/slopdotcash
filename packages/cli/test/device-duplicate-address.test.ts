import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";

describe("cli device network urls", () => {
  it("an address on two interfaces is listed once", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-dup-"));
    try {
      const appDir = path.join(rootDir, "apps", "app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "dup-root" }));
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42", "192.168.1.42", "10.0.0.5"],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };
      const result = await runDeviceWith(
        { flags: { app: undefined, host: undefined, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true } },
        { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } },
        ops,
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        const data = result.data as { readonly networkUrls: readonly string[] };
        expect(data.networkUrls).toEqual(["http://192.168.1.42:5173/", "http://10.0.0.5:5173/"]);
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
