import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("status spec listing", () => {
  test("a directory or broken symlink named like a spec is not a spec, a spec file is", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-spec-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "spec", "x.md"), { recursive: true });
      fs.mkdirSync(path.join(scratch, "spec", "sub"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "spec", "real.md"), "# Real\n");
      fs.writeFileSync(path.join(scratch, "spec", "sub", "nested.md"), "# Nested\n");
      fs.symlinkSync(path.join(scratch, "spec", "real.md"), path.join(scratch, "spec", "link.md"));
      fs.symlinkSync(path.join(scratch, "spec", "missing.md"), path.join(scratch, "spec", "broken.md"));

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const data = (JSON.parse(rec.out()) as { readonly data: { readonly specs: readonly string[] } }).data;
      expect(data.specs).toEqual(["spec/link.md", "spec/real.md", "spec/sub/nested.md"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
