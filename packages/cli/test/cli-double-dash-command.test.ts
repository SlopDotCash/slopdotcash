import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

async function run(rootDir: string, argv: readonly string[]): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const io: CliIo = { writeOut: (text) => out.push(text), writeErr: (text) => err.push(text) };
  const code = await runCli({ argv, commands, rootDir, cwd: rootDir, io });
  return { code, out: out.join(""), err: err.join("") };
}

describe("CLI double-dash separator before the command", () => {
  test("runs the command that follows a leading -- separator", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-double-dash-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      const separated = await run(scratch, ["--", "status", "--json"]);
      expect(separated.code).toBe(0);
      expect(JSON.parse(separated.out) as unknown).toMatchObject({ ok: true, command: "status" });
      const plain = await run(scratch, ["status", "--json"]);
      expect(plain.code).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("treats a flag-like token after the separator as the command name", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-double-dash-"));
    try {
      const result = await run(scratch, ["--", "--json"]);
      expect(result.code).toBe(2);
      expect(result.err).toContain('Unknown command "--json"');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
