import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace quote member", () => {
  it("keeps quotes and a hash inside quoted members and ignores apostrophes in comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quote-"));
    try {
      for (const crate of ["it's", "a#b", 'a"b', "a]b", "two", "caf\u00e9"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = [\n  "crates/it\'s", # don\'t drop this\n  # don\'t ship the old one yet\n  "crates/a#b",\n  \'crates/a"b\',\n  "crates/a]b",\n  "crates/two",\n  "crates/caf\\u00e9",\n]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(['crates/a"b', "crates/a#b", "crates/a]b", "crates/caf\u00e9", "crates/it's", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
