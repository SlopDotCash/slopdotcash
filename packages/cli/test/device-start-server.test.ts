import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps } from "../src/commands/device.ts";

describe("device startServer output", () => {
  test("the server keeps logging after start returns instead of dying on EPIPE", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-start-"));
    const port = 53173;
    const logPath = path.join(os.tmpdir(), `vibestack-device-${String(port)}.log`);
    try {
      const binDir = path.join(rootDir, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      const vite = path.join(binDir, "vite");
      fs.writeFileSync(
        vite,
        [
          "#!/usr/bin/env node",
          `console.log("Local: http://127.0.0.1:${String(port)}/");`,
          "let n = 0;",
          "setInterval(() => { n += 1; console.log(`hmr update ${String(n)}`); }, 50);",
          "",
        ].join("\n"),
      );
      fs.chmodSync(vite, 0o755);

      const started = await defaultDeviceOps.startServer({
        rootDir,
        appDir: rootDir,
        host: "127.0.0.1",
        port,
        https: false,
      });
      expect(started.ok).toBe(true);
      try {
        await new Promise((resolve) => setTimeout(resolve, 400));
        const log = fs.readFileSync(logPath, "utf8");
        expect(log).toContain("hmr update 3");
      } finally {
        started.stop?.();
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
      fs.rmSync(logPath, { force: true });
    }
  });
});
