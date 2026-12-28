import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";
import { parseTomlStringArray } from "../../util.ts";

const workspace = /^\[workspace\]$/i;

describe("parseTomlStringArray", () => {
  it("keeps # and ] inside quoted members and still strips trailing comments", () => {
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a#b", "crates/plain"]', workspace, "members")).toEqual(["crates/a#b", "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a]b", "crates/plain"]', workspace, "members")).toEqual(["crates/a]b", "crates/plain"]);
    expect(parseTomlStringArray("[workspace]\nmembers = ['crates/quo\"te', \"crates/plain\"]", workspace, "members")).toEqual(['crates/quo"te', "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = [\n  "crates/a#b",\n  "crates/plain",\n]', workspace, "members")).toEqual(["crates/a#b", "crates/plain"]);
    expect(parseTomlStringArray('[workspace]\nmembers = ["crates/a", "crates/b"] # comment', workspace, "members")).toEqual(["crates/a", "crates/b"]);
  });

  it("does not swallow the next key's array when the value is not an array", () => {
    expect(parseTomlStringArray('[workspace]\nmembers = "crates/a"\nexclude = ["crates/b"]', workspace, "members")).toEqual([]);
    expect(parseTomlStringArray("[workspace]\nmembers = 3\nexclude = ['crates/b']", workspace, "members")).toEqual([]);
    expect(parseTomlStringArray('[workspace]\nexclude = ["crates/b"]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
  });

  it("finds Cargo workspace members whose paths hold # or ]", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-cargo-"));
    try {
      for (const member of ["crates/a#b", "crates/a]b", "crates/plain"]) mkdirSync(join(root, member), { recursive: true });
      writeFileSync(join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/a#b", "crates/a]b", "crates/plain"] # comment\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/a#b", "crates/a]b", "crates/plain"]);
      writeFileSync(join(root, "Cargo.toml"), '[workspace]\nmembers = "crates/plain"\nexclude = ["crates/a#b"]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
