import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps } from "../src/commands/device.ts";

describe("device vite port parsing", () => {
  test("a port split across stdout chunks is read whole", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-port-"));
    try {
      const binDir = path.join(rootDir, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      const vite = path.join(binDir, "vite");
      fs.writeFileSync(
        vite,
        "#!/usr/bin/env node\nprocess.stdout.write('  Local:   http://localhost:517');\nsetTimeout(() => process.stdout.write('3/\\n'), 50);\nsetInterval(() => undefined, 1000);\n",
      );
      fs.chmodSync(vite, 0o755);
      const started = await defaultDeviceOps.startServer({ rootDir, appDir: rootDir, host: "127.0.0.1", port: 5173, https: false });
      try {
        expect(started.ok).toBe(true);
        expect(started.port).toBe(5173);
      } finally {
        started.stop?.();
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
