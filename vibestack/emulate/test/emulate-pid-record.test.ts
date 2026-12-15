import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listEmulatorProcesses, stopEmulators } from "../runtime.ts";

const rootWithRecord = (pid: number): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pid-record-"));
  const dir = path.join(root, ".spec-cache", "emulate", "pids");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "svc.json"), JSON.stringify({
    service: "svc", pid, startCommand: "serve", baseUrlEnv: "SVC_BASE_URL",
    logFile: ".spec-cache/emulate/logs/svc.log", startedAt: new Date().toISOString(),
  }));
  return root;
};

describe("emulator pid records", () => {
  it("does not treat init or this process as a tracked emulator", async () => {
    for (const pid of [1, process.pid, 1.5]) {
      const root = rootWithRecord(pid);
      expect(await stopEmulators(root, { service: "svc" })).toEqual([{ service: "svc", stopped: false, wasRunning: false }]);
      expect(await listEmulatorProcesses(root)).toEqual({ running: [], pruned: [] });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
