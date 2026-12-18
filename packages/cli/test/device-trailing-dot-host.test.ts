import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeOps(): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => ["192.168.1.42"],
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => [],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
  };
}

describe("device trailing-dot host", () => {
  test("serves on the host a trailing-dot --host names", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-trailing-dot-"));
    try {
      const appDir = path.join(rootDir, "apps", "app");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ctx: CliContext = {
        rootDir,
        cwd: rootDir,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const run = (host: string) =>
        runDeviceWith(
          {
            flags: {
              app: undefined,
              host,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": true,
            },
          },
          ctx,
          makeOps(),
        );

      const loopback = await run("localhost.");
      expect(loopback.ok).toBe(true);
      expect(loopback.data).toMatchObject({
        host: "localhost",
        localUrl: "http://localhost:5173/",
        networkUrls: [],
      });

      const named = await run("example.local.");
      expect(named.ok).toBe(true);
      expect(named.data).toMatchObject({
        host: "example.local",
        localUrl: "http://example.local:5173/",
        networkUrls: ["http://example.local:5173/"],
      });

      const plain = await run("localhost");
      expect(plain.ok).toBe(true);
      expect(plain.data).toMatchObject({ host: "localhost", networkUrls: [] });

      const doubled = await run("localhost..");
      expect(doubled.ok).toBe(false);
      if (!doubled.ok) expect(doubled.exitCode).toBe(2);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
