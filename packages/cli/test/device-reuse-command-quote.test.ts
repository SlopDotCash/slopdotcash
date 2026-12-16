import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/index.ts";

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

async function commandsFor(app: string): Promise<readonly string[]> {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-quote-"));
  try {
    const appDir = path.join(rootDir, app);
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "quoted-app" }));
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
    if (!result.ok) throw new Error(result.message);
    return (result.data as { readonly commands: readonly string[] }).commands;
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
}

describe("device reuse commands", () => {
  test("quotes an app path with spaces so the printed command names one --app value", async () => {
    expect(await commandsFor("my app")).toEqual(["pnpm cli device --android --app 'my app' --port 5173"]);
  });

  test("escapes an embedded single quote so the printed command stays one --app value", async () => {
    expect(await commandsFor("o'clock")).toEqual(["pnpm cli device --android --app 'o'\\''clock' --port 5173"]);
  });

  test("single-quotes a command substitution so pasting the printed command cannot run it", async () => {
    expect(await commandsFor("$(touch pwned)")).toEqual([
      "pnpm cli device --android --app '$(touch pwned)' --port 5173",
    ]);
  });

  test("single-quotes a backtick sequence so pasting the printed command cannot run it", async () => {
    expect(await commandsFor("`id`")).toEqual(["pnpm cli device --android --app '`id`' --port 5173"]);
  });

  test("leaves a plain app path unquoted", async () => {
    expect(await commandsFor("apps/custom")).toEqual(["pnpm cli device --android --app apps/custom --port 5173"]);
  });
});
