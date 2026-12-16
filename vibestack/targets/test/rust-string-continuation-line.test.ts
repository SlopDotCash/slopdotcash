import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { lintPolyglotOwner } from "../../lint-polyglot.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("Rust string line continuation", () => {
  it("counts the continued line when reporting later issues", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-rust-continuation-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "lib.rs"),
      '#![forbid(unsafe_code)]\nconst S: &str = "a\\\n  b";\n// TODO later\n',
    );
    const result = await lintPolyglotOwner(dir, "rust");
    expect(result.issues.filter((issue) => issue.rule === "rust/hygiene").map((issue) => issue.line)).toEqual([4]);
  });
});
