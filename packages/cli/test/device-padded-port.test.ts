import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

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

describe("device --port padding", () => {
  test("reads the port a padded --port names, and still refuses a padded non-port", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-port-"));
    try {
      fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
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

      const accepted = await runDeviceWith({ flags: { ...flags, port: " 5173 " }, positionals: [] }, ctx, ops);
      expect(accepted.ok).toBe(true);
      if (accepted.ok) expect((accepted.data as { readonly port: number }).port).toBe(5173);

      for (const port of [" 0 ", " 65536 ", " 5173x "]) {
        const refused = await runDeviceWith({ flags: { ...flags, port }, positionals: [] }, ctx, ops);
        expect(refused).toEqual({
          ok: false,
          message: `Invalid port "${port}". Provide an integer from 1 to 65535.`,
          exitCode: 2,
        });
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
