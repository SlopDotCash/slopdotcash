import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { startEmulators, stopEmulators } from "../runtime.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const entry = (service: string, port: number) => ({
  service, kind: "http", provider: "vibestack-custom", baseUrlEnv: "EMU_URL",
  files: [], status: "unverified", contractHash: "", port,
  startCommand: "node -e \"setInterval(() => {}, 1000)\"",
});

it("refuses two services whose names share one pid/log state file", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-emulate-slug-"));
  dirs.push(root);
  fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
  fs.writeFileSync(path.join(root, "emulators", "manifest.json"),
    JSON.stringify({ version: 1, entries: [entry("Maps API", 18101), entry("maps-api", 18102)] }));
  await expect(startEmulators(root)).rejects.toThrow(/share the state file "maps-api\.json"/);
  expect(fs.existsSync(path.join(root, ".spec-cache", "emulate", "pids", "maps-api.json"))).toBe(false);
});

it("does not stop another service that shares the state file name", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-emulate-slug-"));
  dirs.push(root);
  const pids = path.join(root, ".spec-cache", "emulate", "pids");
  fs.mkdirSync(pids, { recursive: true });
  fs.writeFileSync(path.join(pids, "maps-api.json"), JSON.stringify({
    service: "Maps API", pid: process.pid, startCommand: "node server.js",
    baseUrlEnv: "EMU_URL", logFile: "maps-api.log", startedAt: new Date().toISOString(),
  }));
  await expect(stopEmulators(root, { service: "maps-api" })).rejects.toThrow(/belongs to "Maps API"/);
});
