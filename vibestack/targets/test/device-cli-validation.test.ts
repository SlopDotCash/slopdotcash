import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const spec = path.resolve(import.meta.dirname, "../../spec.ts");

function device(args: string[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-device-"));
  try {
    return spawnSync(process.execPath, [spec, "device", dir, ...args, "--json"], { encoding: "utf8", timeout: 15_000 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("device option validation", () => {
  it("rejects conflicting, mode-irrelevant, duplicate and blank options", () => {
    for (const args of [
      ["--url", "http://127.0.0.1:3000", "--port", "5173"],
      ["--url", "http://127.0.0.1:3000", "--host", "0.0.0.0"],
      ["--capacitor", "--scheme", "App"],
      ["--tauri", "--url", "http://127.0.0.1:3000"],
      ["--uniffi", "--allow-exposure"],
      ["--allow-exposure"],
      ["--target", "a", "--target", "b"],
      ["--port", "5173", "--port", "5174"],
      ["--host", " "],
      [""],
    ]) {
      const result = device(args);
      expect(result.status, args.join(" ")).toBe(2);
      expect(JSON.parse(result.stdout), args.join(" ")).toMatchObject({ ok: false, code: "INVALID_OPTION" });
    }
  });

  it("lists --app in the device usage", () => {
    const result = spawnSync(process.execPath, [spec, "device", "--help"], { encoding: "utf8", timeout: 15_000 });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("[--app <dir>]");
  });
});
