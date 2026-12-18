import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps, type DeviceSummary } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): string {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-shorthand-"));
  fs.mkdirSync(path.join(rootDir, "apps", "app"), { recursive: true });
  fs.writeFileSync(path.join(rootDir, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
  return rootDir;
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

async function serve(rootDir: string, host: string): Promise<DeviceSummary> {
  const ctx: CliContext = { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
  const result = await runDeviceWith(
    { flags: { app: undefined, host, port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true }, positionals: [] },
    ctx,
    ops,
  );
  if (!result.ok) throw new Error(result.message);
  return result.data as DeviceSummary;
}

describe("device shorthand numeric hosts", () => {
  test("treats shorthand loopback spellings as loopback, not network exposure", async () => {
    const rootDir = makeWorkspace();
    try {
      for (const host of ["127.1", "127.0.1", "0177.0.0.1"]) {
        const summary = await serve(rootDir, host);
        expect(summary.networkUrls).toEqual([]);
        expect(summary.exposureWarning).toBeUndefined();
      }
      const wildcard = await serve(rootDir, "0");
      expect(wildcard.localUrl).toBe("http://127.0.0.1:5173/");
      expect(wildcard.networkUrls).toEqual(["http://192.168.1.42:5173/"]);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  test("still reports a LAN host as network exposure", async () => {
    const rootDir = makeWorkspace();
    try {
      const summary = await serve(rootDir, "192.168.1.42");
      expect(summary.networkUrls).toEqual(["http://192.168.1.42:5173/"]);
      expect(summary.exposureWarning).toContain("Anyone on this network");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
