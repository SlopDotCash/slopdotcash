import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runEmulateCommand } from "../cli.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("emulate boolean flags", () => {
  it("honours --json=true instead of calling json unknown", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emulate-bool-"));
    tempDirs.push(dir);
    const out: string[] = [];
    const err: string[] = [];
    const code = await runEmulateCommand(["audit", "--json=true"], dir, {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    });
    expect(err.join("")).not.toContain("unknown option: --json");
    expect(code).not.toBe(2);
  });

  it("refuses a boolean flag value that is neither true nor false", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emulate-bool-"));
    tempDirs.push(dir);
    const err: string[] = [];
    const code = await runEmulateCommand(["audit", "--json=yes"], dir, {
      stdout: () => {},
      stderr: (text) => err.push(text),
    });
    expect(code).toBe(2);
    expect(err.join("")).toContain("--json must be true or false");
  });
});
