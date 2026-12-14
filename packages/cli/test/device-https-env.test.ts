import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps } from "../src/commands/device.ts";

describe("device server HTTPS environment", () => {
  test("an inherited VIBESTACK_DEVICE_HTTPS does not override a missing --https flag", async () => {
    if (process.platform === "win32") return;
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-https-env-"));
    const appDir = path.join(rootDir, "apps", "app");
    const binDir = path.join(rootDir, "node_modules", ".bin");
    const recordPath = path.join(rootDir, "vite-env.txt");
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(
      path.join(binDir, "vite"),
      [
        "#!/usr/bin/env node",
        'const fs = require("node:fs");',
        'fs.writeFileSync(process.env.FAKE_VITE_RECORD, process.env.VIBESTACK_DEVICE_HTTPS ?? "");',
        'console.log("http://127.0.0.1:5199/");',
        "setInterval(() => undefined, 1000);",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const previousHttps = process.env.VIBESTACK_DEVICE_HTTPS;
    const previousRecord = process.env.FAKE_VITE_RECORD;
    process.env.VIBESTACK_DEVICE_HTTPS = "1";
    process.env.FAKE_VITE_RECORD = recordPath;
    try {
      const started = await defaultDeviceOps.startServer({
        rootDir,
        appDir,
        host: "127.0.0.1",
        port: 5199,
        https: false,
      });
      expect(started.ok).toBe(true);
      started.stop?.();
      expect(fs.readFileSync(recordPath, "utf8")).not.toBe("1");
    } finally {
      if (previousHttps === undefined) delete process.env.VIBESTACK_DEVICE_HTTPS;
      else process.env.VIBESTACK_DEVICE_HTTPS = previousHttps;
      if (previousRecord === undefined) delete process.env.FAKE_VITE_RECORD;
      else process.env.FAKE_VITE_RECORD = previousRecord;
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
