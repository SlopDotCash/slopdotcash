import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("emulate --timeout range", () => {
  test("refuses a timeout past the largest timer delay instead of wrapping it", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-timeout-overflow-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      const rec = createRecorder();
      expect(
        await runCli({ argv: ["emulate", "status", "--timeout", "2147483648", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io }),
      ).toBe(2);
      const parsed = JSON.parse(rec.out()) as { readonly ok: boolean; readonly error: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("--timeout");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
