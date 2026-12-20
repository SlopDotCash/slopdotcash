import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace bracket member", () => {
  it("keeps a ] inside a quoted member path instead of ending the members array there", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-bracket-"));
    try {
      for (const crate of ["a]b", "c[d", "two"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/a]b", \'crates/c[d\', "crates/two"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/a]b", "crates/c[d", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
