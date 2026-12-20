import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace escape member", () => {
  it("decodes TOML basic-string escapes in member paths and ignores apostrophes in comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-escape-"));
    try {
      for (const crate of ["café", "it's", "a#b", "two"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = [\n  "crates/caf\\u00e9", # don\'t drop this\n  "crates/it\'s",\n  "crates/a#b",\n  "crates/two",\n]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/a#b", "crates/café", "crates/it's", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
