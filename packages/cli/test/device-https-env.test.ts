import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps } from "../src/commands/device.ts";

function makeFakeVite(): { readonly rootDir: string; readonly appDir: string; readonly envLog: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-https-env-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  const binDir = path.join(rootDir, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  const envLog = path.join(rootDir, "env.txt");
  const stub = path.join(binDir, "vite-stub.mjs");
  fs.writeFileSync(
    stub,
    [
      'import fs from "node:fs";',
      `fs.writeFileSync(${JSON.stringify(envLog)}, String(process.env.VIBESTACK_DEVICE_HTTPS));`,
      'console.log("Local: http://127.0.0.1:5199/");',
      "setInterval(() => undefined, 1000);",
    ].join("\n"),
  );
  fs.writeFileSync(path.join(binDir, "vite"), `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`, {
    mode: 0o755,
  });
  return { rootDir, appDir, envLog, cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }) };
}

describe("device VIBESTACK_DEVICE_HTTPS inheritance", () => {
  test("an http run leaves VIBESTACK_DEVICE_HTTPS unset instead of inheriting =1 from the parent environment", async () => {
    const fake = makeFakeVite();
    const previous = process.env.VIBESTACK_DEVICE_HTTPS;
    process.env.VIBESTACK_DEVICE_HTTPS = "1";
    try {
      const started = await defaultDeviceOps.startServer({
        rootDir: fake.rootDir,
        appDir: fake.appDir,
        host: "127.0.0.1",
        port: 5199,
        https: false,
      });
      try {
        expect(started.ok).toBe(true);
        expect(fs.readFileSync(fake.envLog, "utf8")).toBe("undefined");
      } finally {
        started.stop?.();
      }
    } finally {
      if (previous === undefined) delete process.env.VIBESTACK_DEVICE_HTTPS;
      else process.env.VIBESTACK_DEVICE_HTTPS = previous;
      fake.cleanup();
    }
  });

  test("an https run still sets VIBESTACK_DEVICE_HTTPS=1 for the child", async () => {
    const fake = makeFakeVite();
    try {
      const started = await defaultDeviceOps.startServer({
        rootDir: fake.rootDir,
        appDir: fake.appDir,
        host: "127.0.0.1",
        port: 5199,
        https: true,
      });
      try {
        expect(started.ok).toBe(true);
        expect(fs.readFileSync(fake.envLog, "utf8")).toBe("1");
      } finally {
        started.stop?.();
      }
    } finally {
      fake.cleanup();
    }
  });
});
