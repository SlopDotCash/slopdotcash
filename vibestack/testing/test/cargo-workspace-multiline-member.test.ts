import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace multiline member (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("reads multi-line TOML member strings and decoded escaped quotes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-multiline-"));
    try {
      for (const crate of ["one", "two", "a#b]c", 'a"b', "three"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = [\n  """crates/one""", # don\'t drop this\n  \'\'\'\ncrates/two\n\'\'\',\n  """crates/a#b]c""",\n  "crates/a\\"b",\n  "crates/three",\n]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(['crates/a"b', "crates/a#b]c", "crates/one", "crates/three", "crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads multi-line members whose value ends in one or two quotes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-multiline-"));
    try {
      for (const crate of ['a"', 'b""', "c'", "d''", "plain"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      // Four/five consecutive quotes: one/two trailing value quotes plus the
      // three-quote closing delimiter, for both basic and literal strings.
      fs.writeFileSync(path.join(root, "Cargo.toml"), [
        "[workspace]",
        "members = [",
        '  """crates/a"""",',
        '  """crates/b""""",',
        "  '''crates/c'''',",
        "  '''crates/d''''',",
        '  "crates/plain",',
        "]",
        "",
      ].join("\n"));
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(['crates/a"', 'crates/b""', "crates/c'", "crates/d''", "crates/plain"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
