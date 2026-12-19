import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

interface StatusData {
  readonly project: string;
  readonly packages: readonly { readonly name: string; readonly path: string }[];
}

function createWorkspace(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-blank-name-"));
  fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "   " }));
  for (const [dir, name] of [
    ["packages/blank", ""],
    ["packages/spaced", "  "],
    ["packages/named", "@repo/named"],
  ] as const) {
    fs.mkdirSync(path.join(scratch, dir), { recursive: true });
    fs.writeFileSync(path.join(scratch, dir, "package.json"), JSON.stringify({ name }));
  }
  return scratch;
}

describe("status with blank manifest names", () => {
  test("names the project and packages by their directories instead of showing blanks", async () => {
    const scratch = createWorkspace();
    try {
      const json = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: json.io })).toBe(0);
      const payload = JSON.parse(json.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect(payload.ok).toBe(true);
      expect(payload.data.project).toBe(path.basename(scratch));
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.path])).toEqual([
        ["packages/blank", "packages/blank"],
        ["@repo/named", "packages/named"],
        ["packages/spaced", "packages/spaced"],
      ]);

      const text = createRecorder();
      expect(await runCli({ argv: ["status"], commands, rootDir: scratch, cwd: scratch, io: text.io })).toBe(0);
      expect(text.out().startsWith(`${path.basename(scratch)}  specs:`)).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
