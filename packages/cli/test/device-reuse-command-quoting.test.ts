import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

const ops: DeviceOps = {
  platform: "darwin",
  lanAddresses: () => [],
  probeAppDir: () => Promise.resolve(undefined),
  listAndroidDevices: () => [],
  adbReverse: () => ({ ok: true }),
  openAndroidUrl: () => ({ ok: true }),
  openIosUrl: () => ({ ok: true }),
  startServer: ({ port }) => Promise.resolve({ ok: true, port }),
};

async function reuseCommands(app: string): Promise<readonly string[]> {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-reuse-"));
  try {
    fs.mkdirSync(path.join(rootDir, app), { recursive: true });
    fs.writeFileSync(path.join(rootDir, app, "package.json"), JSON.stringify({ name: "@repo/probe-app" }));
    const flags: DeviceFlags = {
      app,
      host: "127.0.0.1",
      port: "5173",
      https: false,
      ios: false,
      android: false,
      target: undefined,
      "dry-run": true,
    };
    const ctx: CliContext = {
      rootDir,
      cwd: rootDir,
      json: true,
      io: { writeOut: () => undefined, writeErr: () => undefined },
    };
    const result = await runDeviceWith({ flags }, ctx, ops);
    expect(result.ok).toBe(true);
    return result.ok ? (result.data as { readonly commands: readonly string[] }).commands : [];
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
}

describe("device reuse commands", () => {
  test("quotes an app path with a space so the printed command names the same app", async () => {
    expect(await reuseCommands("apps/my app")).toEqual([
      "pnpm cli device --ios --app 'apps/my app' --port 5173",
      "pnpm cli device --android --app 'apps/my app' --port 5173",
    ]);
  });

  test("leaves a shell-safe app path unquoted", async () => {
    expect(await reuseCommands("apps/plain-app")).toEqual([
      "pnpm cli device --ios --app apps/plain-app --port 5173",
      "pnpm cli device --android --app apps/plain-app --port 5173",
    ]);
  });

  test("uses the equals form for a dash-leading app path so the printed command parses", async () => {
    expect(await reuseCommands("--ios")).toEqual([
      "pnpm cli device --ios --app=--ios --port 5173",
      "pnpm cli device --android --app=--ios --port 5173",
    ]);
    expect(await reuseCommands("-x")).toEqual([
      "pnpm cli device --ios --app=-x --port 5173",
      "pnpm cli device --android --app=-x --port 5173",
    ]);
  });
});
