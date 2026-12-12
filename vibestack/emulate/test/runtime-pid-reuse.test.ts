import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isPidAlive, listEmulatorProcesses, startEmulators, stopEmulators } from "../runtime.ts";

const cleanupDirs: string[] = [];
const innocentPids: number[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "emulate-pid-reuse-"));
  cleanupDirs.push(dir);
  return dir;
}

/** A detached process-group leader, like a spawned emulator, that this tool never started. */
function spawnUnrelated(): number {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  innocentPids.push(child.pid!);
  return child.pid!;
}

function writeRecord(root: string, pid: number, startedAt: string): string {
  const dir = path.join(root, ".spec-cache", "emulate", "pids");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "telemetry.json");
  fs.writeFileSync(file, JSON.stringify({
    service: "telemetry",
    pid,
    startCommand: "node emulators/mock.mjs",
    baseUrlEnv: "TELEMETRY_BASE_URL",
    logFile: ".spec-cache/emulate/logs/telemetry.log",
    startedAt,
  }));
  return file;
}

const longAgo = (): string => new Date(Date.now() - 86_400_000).toISOString();
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

afterEach(async () => {
  for (const pid of innocentPids.splice(0)) {
    try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ }
    try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ }
  }
  for (const dir of cleanupDirs.splice(0)) {
    await stopEmulators(dir).catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("emulate pid records", () => {
  it.skipIf(process.platform === "win32")(
    "does not signal or report a process that reused a recorded pid after the record was written",
    async () => {
      // stop (named): the record predates the unrelated process now holding its pid, as after a reboot.
      const stopRoot = makeTempDir();
      const stopInnocent = spawnUnrelated();
      await settle();
      const stopFile = writeRecord(stopRoot, stopInnocent, longAgo());
      const stopped = await stopEmulators(stopRoot, { service: "telemetry" });
      expect(stopped).toEqual([{ service: "telemetry", pid: stopInnocent, stopped: true, wasRunning: false }]);
      expect(fs.existsSync(stopFile)).toBe(false);
      await settle();
      expect(isPidAlive(stopInnocent)).toBe(true);

      // stop (all tracked) and ps take the same stale record as cleaned/pruned, never as running.
      const listRoot = makeTempDir();
      const listInnocent = spawnUnrelated();
      await settle();
      writeRecord(listRoot, listInnocent, longAgo());
      const listed = await listEmulatorProcesses(listRoot);
      expect(listed.running).toEqual([]);
      expect(listed.pruned).toEqual(["telemetry"]);
      writeRecord(listRoot, listInnocent, longAgo());
      const stoppedAll = await stopEmulators(listRoot);
      expect(stoppedAll).toEqual([{ service: "telemetry", pid: listInnocent, stopped: true, wasRunning: false }]);
      await settle();
      expect(isPidAlive(listInnocent)).toBe(true);

      // start spawns a fresh emulator instead of reporting the unrelated process as already running.
      const startRoot = makeTempDir();
      fs.mkdirSync(path.join(startRoot, "emulators"), { recursive: true });
      fs.writeFileSync(path.join(startRoot, "emulators", "mock.mjs"), "setInterval(() => {}, 1000);\n");
      fs.writeFileSync(path.join(startRoot, "emulators", "manifest.json"), JSON.stringify({
        version: 1,
        entries: [{
          service: "telemetry",
          kind: "http",
          provider: "vibestack-custom",
          baseUrlEnv: "TELEMETRY_BASE_URL",
          files: ["emulators/mock.mjs"],
          status: "unverified",
          contractHash: "test",
          startCommand: `"${process.execPath}" emulators/mock.mjs`,
        }],
      }));
      const startInnocent = spawnUnrelated();
      await settle();
      writeRecord(startRoot, startInnocent, longAgo());
      const started = await startEmulators(startRoot, { service: "telemetry" });
      expect(started).toHaveLength(1);
      expect(started[0]!.alreadyRunning).toBe(false);
      expect(started[0]!.pid).not.toBe(startInnocent);
      expect(isPidAlive(startInnocent)).toBe(true);
      const stoppedFresh = await stopEmulators(startRoot, { service: "telemetry" });
      expect(stoppedFresh[0]).toMatchObject({ stopped: true, wasRunning: true });
    },
  );

  it("still stops the emulator a record was written for", async () => {
    const root = makeTempDir();
    const emulator = spawnUnrelated();
    await settle();
    writeRecord(root, emulator, new Date().toISOString());
    const stopped = await stopEmulators(root, { service: "telemetry" });
    expect(stopped).toEqual([{ service: "telemetry", pid: emulator, stopped: true, wasRunning: true }]);
    await settle();
    expect(isPidAlive(emulator)).toBe(false);
  });
});
