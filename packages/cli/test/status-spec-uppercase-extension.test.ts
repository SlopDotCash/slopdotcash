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

describe("status spec uppercase extension", () => {
  test("lists spec files whose markdown extension is not lowercase", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-spec-case-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "root" }));
      fs.mkdirSync(path.join(scratch, "spec", "sub"), { recursive: true });
      for (const file of ["a.MD", "b.md", "c.Md", "sub/d.mD", "e.markdown", "f.txt"]) {
        fs.writeFileSync(path.join(scratch, "spec", file), "# spec\n");
      }
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const parsed = JSON.parse(rec.out()) as { readonly data: { readonly specs: readonly string[] } };
      expect(parsed.data.specs).toEqual(["spec/a.MD", "spec/b.md", "spec/c.Md", "spec/sub/d.mD"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
