import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace quote member", () => {
  it("keeps the other quote character inside a quoted member path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quote-"));
    try {
      for (const crate of ["it's", 'a"b', "a]b", "two"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/it\'s", \'crates/a"b\', "crates/a\\"b", "crates/a]b", "crates/two"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(['crates/a"b', "crates/a]b", "crates/it's", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
