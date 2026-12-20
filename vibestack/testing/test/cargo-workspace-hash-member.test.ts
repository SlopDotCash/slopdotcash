import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace hash member", () => {
  it("keeps a # inside a quoted member path and still drops a trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-hash-"));
    try {
      for (const crate of ["#one", "my #one", "a #b", "two"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace] # the workspace\nmembers = ["crates/#one", "crates/my #one", \'crates/a #b\', "crates/two"] # all crates\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/#one", "crates/a #b", "crates/my #one", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
