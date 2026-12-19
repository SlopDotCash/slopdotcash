import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

describe("device numeric loopback host", () => {
  test("treats hex and octal spellings of loopback and wildcard as those addresses", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-numeric-host-"));
    try {
      fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), "{}");
      const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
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
      const flags = { app: undefined, port: undefined, https: false, ios: false, android: false, target: undefined, "dry-run": true };
      for (const host of ["0x7f.0.0.1", "0177.0.0.1"]) {
        const result = await runDeviceWith({ flags: { ...flags, host } }, ctx, ops);
        expect(result.ok).toBe(true);
        if (result.ok) {
          const data = result.data as { readonly host: string; readonly networkUrls: readonly string[]; readonly exposureWarning?: string };
          expect(data.host).toBe("127.0.0.1");
          expect(data.networkUrls).toEqual([]);
          expect(data.exposureWarning).toBeUndefined();
        }
      }
      const wildcard = await runDeviceWith({ flags: { ...flags, host: "0x0.0.0.0" } }, ctx, ops);
      expect(wildcard.ok).toBe(true);
      if (wildcard.ok) {
        const data = wildcard.data as { readonly host: string; readonly localUrl: string; readonly networkUrls: readonly string[] };
        expect(data.host).toBe("0.0.0.0");
        expect(data.localUrl).toBe("http://127.0.0.1:5173/");
        expect(data.networkUrls).toEqual(["http://192.168.1.42:5173/"]);
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
