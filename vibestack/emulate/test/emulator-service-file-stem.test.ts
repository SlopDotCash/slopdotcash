import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { startEmulators, stopEmulators } from "../runtime.ts";

it("tracks two services whose names slugify alike as two processes", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emu-stem-"));
  const entry = (service: string) => ({
    service,
    kind: "http",
    provider: "vibestack-custom",
    baseUrlEnv: "X_BASE_URL",
    files: [],
    status: "unverified",
    contractHash: "",
    startCommand: "sleep 30",
  });
  fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "emulators", "manifest.json"),
    JSON.stringify({ version: 1, entries: [entry("foo bar"), entry("foo-bar")] }),
  );
  try {
    const [first] = await startEmulators(root, { service: "foo bar", timeoutMs: 2_000 });
    const [second] = await startEmulators(root, { service: "foo-bar", timeoutMs: 2_000 });
    expect(first?.service).toBe("foo bar");
    expect(second?.service).toBe("foo-bar");
    expect(second?.alreadyRunning).toBe(false);
    expect(second?.pid).not.toBe(first?.pid);
    const [stopped] = await stopEmulators(root, { service: "foo-bar" });
    expect(stopped?.service).toBe("foo-bar");
    expect(() => process.kill(first!.pid, 0)).not.toThrow();
  } finally {
    await stopEmulators(root);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
