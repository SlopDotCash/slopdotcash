import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly appRealPath: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-reuse-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "reuse-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return {
    rootDir,
    appRealPath: fs.realpathSync(appDir),
    cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }),
  };
}

function makeCtx(rootDir: string): CliContext {
  return {
    rootDir,
    cwd: rootDir,
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

function makeOps(appRealPath: string, reachable: ReadonlySet<string>): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => ["192.168.1.42"],
    probeAppDir: (url) => Promise.resolve(reachable.has(url) ? appRealPath : undefined),
    listAndroidDevices: () => [],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
  };
}

function flags(host: string) {
  return {
    app: undefined,
    host,
    port: "5173",
    https: false,
    ios: false,
    android: false,
    target: undefined,
    "dry-run": false,
  };
}

describe("device reuse reports the existing server's actual bind scope", () => {
  test("a loopback-only existing server is not reported as reachable on the LAN", async () => {
    const ws = makeWorkspace();
    try {
      const result = await runDeviceWith(
        { flags: flags("0.0.0.0") },
        makeCtx(ws.rootDir),
        makeOps(ws.appRealPath, new Set(["http://127.0.0.1:5173/"])),
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain("loopback");
    } finally {
      ws.cleanup();
    }
  });

  test("a LAN-reachable existing server keeps its exposure warning on a loopback request", async () => {
    const ws = makeWorkspace();
    try {
      const result = await runDeviceWith(
        { flags: flags("127.0.0.1") },
        makeCtx(ws.rootDir),
        makeOps(ws.appRealPath, new Set(["http://127.0.0.1:5173/", "http://192.168.1.42:5173/"])),
      );
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({
        networkUrls: ["http://192.168.1.42:5173/"],
        reused: true,
      });
      expect(result.data).toHaveProperty("exposureWarning");
    } finally {
      ws.cleanup();
    }
  });
});
