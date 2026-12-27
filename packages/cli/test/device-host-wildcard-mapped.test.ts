import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-wildcard-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "wildcard-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

describe("device wildcard host classification", () => {
  test("treats the IPv4-mapped unspecified address as a wildcard bind, like 0.0.0.0 and ::", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = {
        rootDir: ws.rootDir,
        cwd: ws.rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42", "10.0.0.5"],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };

      for (const rawHost of ["::ffff:0.0.0.0", "[::ffff:0.0.0.0]", "0:0:0:0:0:ffff:0:0"]) {
        const result = await runDeviceWith(
          {
            flags: {
              app: undefined,
              host: rawHost,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": true,
            },
          },
          ctx,
          ops,
        );
        expect(result.ok).toBe(true);
        expect(result.data).toMatchObject({
          localUrl: "http://[::1]:5173/",
          networkUrls: ["http://192.168.1.42:5173/", "http://10.0.0.5:5173/"],
        });
        expect(result.data).toHaveProperty("exposureWarning");
      }
    } finally {
      ws.cleanup();
    }
  });
});
