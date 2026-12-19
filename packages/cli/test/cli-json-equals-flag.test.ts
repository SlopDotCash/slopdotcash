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
      writeOut: (text) => { stdout.push(text); },
      writeErr: (text) => { stderr.push(text); },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

describe("cli json equals flag", () => {
  test("accepts --json=true and --json=false as the global json flag", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-json-equals-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "root" }));
      for (const argv of [["--json=true", "status"], ["status", "--json=true"], ["status", "--json"]]) {
        const rec = createRecorder();
        expect(await runCli({ argv, commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
        const parsed = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string };
        expect(parsed.ok).toBe(true);
        expect(parsed.command).toBe("status");
      }
      for (const argv of [["--json=false", "status"], ["status", "--json=false"], ["status"]]) {
        const rec = createRecorder();
        expect(await runCli({ argv, commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
        expect(rec.out()).toContain("root  specs:0");
      }
      const asValue = createRecorder();
      expect(
        await runCli({ argv: ["status", "--package=--json=true"], commands, rootDir: scratch, cwd: scratch, io: asValue.io }),
      ).toBe(1);
      expect(asValue.err()).toContain("Unknown workspace package \"--json=true\"");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
