import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { scheduler } from "node:timers/promises";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps, runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

const fakeVite = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
fs.writeFileSync(path.join(process.cwd(), "vite.pid"), String(process.pid));
if (process.env.FAKE_VITE_FAIL === "1") {
  console.error("error when starting dev server: Port is already in use");
  process.exit(1);
}
const port = process.argv[process.argv.indexOf("--port") + 1];
console.log("  Local:   http://127.0.0.1:" + port + "/");
let reloads = 0;
setInterval(() => { console.log("page reload " + String(++reloads)); }, 50);
`;

function makeWorkspace(): { readonly rootDir: string; readonly appDir: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-server-"));
  const appDir = path.join(rootDir, "apps", "app");
  const binDir = path.join(rootDir, "node_modules", ".bin");
  fs.mkdirSync(appDir, { recursive: true });
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "device-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  fs.writeFileSync(path.join(binDir, "vite"), fakeVite, { mode: 0o755 });
  return { rootDir, appDir, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

function makeCtx(rootDir: string): CliContext {
  return { rootDir, cwd: rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
}

const ops: DeviceOps = {
  ...defaultDeviceOps,
  lanAddresses: () => [],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
};

const flags = (port: number) => ({
  app: undefined,
  host: "127.0.0.1",
  port: String(port),
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": false,
});

async function freePort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe.skipIf(process.platform === "win32")("device server lifetime", () => {
  test("the started server keeps logging after the command returns instead of dying on its output pipe", async () => {
    const ws = makeWorkspace();
    let pid: number | undefined;
    try {
      const port = await freePort();
      const result = await runDeviceWith({ flags: flags(port) }, makeCtx(ws.rootDir), ops);
      expect(result.ok).toBe(true);
      pid = Number(fs.readFileSync(path.join(ws.appDir, "vite.pid"), "utf8"));
      await scheduler.wait(500);
      expect(() => process.kill(pid!, 0)).not.toThrow();
      const log = fs.readFileSync(path.join(ws.rootDir, ".spec-cache", "device", `apps-app-${String(port)}.log`), "utf8");
      expect(log).toContain("page reload");
    } finally {
      if (pid !== undefined) {
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          try {
            process.kill(pid, "SIGKILL");
          } catch {
            void 0;
          }
        }
      }
      ws.cleanup();
    }
  });

  test("a server that fails to start still reports its own output", async () => {
    const ws = makeWorkspace();
    process.env.FAKE_VITE_FAIL = "1";
    try {
      const port = await freePort();
      const result = await runDeviceWith({ flags: flags(port) }, makeCtx(ws.rootDir), ops);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain("Port is already in use");
    } finally {
      delete process.env.FAKE_VITE_FAIL;
      ws.cleanup();
    }
  });
});
