import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-lan-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "lan-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return { rootDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

function makeOps(lanAddresses: readonly string[]): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => lanAddresses,
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => [],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
  };
}

async function networkUrlsFor(lanAddresses: readonly string[]): Promise<readonly string[]> {
  const ws = makeWorkspace();
  try {
    const ctx: CliContext = {
      rootDir: ws.rootDir,
      cwd: ws.rootDir,
      json: true,
      io: { writeOut: () => undefined, writeErr: () => undefined },
    };
    const result = await runDeviceWith(
      {
        flags: {
          app: undefined,
          host: "0.0.0.0",
          port: "5173",
          https: false,
          ios: false,
          android: false,
          target: undefined,
          "dry-run": true,
        },
      },
      ctx,
      makeOps(lanAddresses),
    );
    expect(result.ok).toBe(true);
    const data = result.data as { readonly networkUrls: readonly string[] };
    return data.networkUrls;
  } finally {
    ws.cleanup();
  }
}

describe("device LAN address listing", () => {
  test("lists a LAN address once even when more than one interface carries it", async () => {
    expect(await networkUrlsFor(["192.168.1.42", "10.0.0.5", "192.168.1.42"])).toEqual([
      "http://192.168.1.42:5173/",
      "http://10.0.0.5:5173/",
    ]);
  });

  test("still lists distinct LAN addresses in order", async () => {
    expect(await networkUrlsFor(["192.168.1.42", "10.0.0.5"])).toEqual([
      "http://192.168.1.42:5173/",
      "http://10.0.0.5:5173/",
    ]);
  });
});
