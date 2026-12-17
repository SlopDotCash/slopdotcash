import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseTomlStringArray } from "../../util.ts";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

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

  it("reads the spaced and quoted spellings TOML allows for the same table and key", () => {
    expect(parseTomlStringArray('[ workspace ]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray('["workspace"]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray('[workspace]\n"members" = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    const wheel = /^\[tool\.hatch\.build\.targets\.wheel\]$/i;
    expect(parseTomlStringArray("[tool . hatch . build . targets . wheel]\npackages = ['src/pkg']", wheel, "packages")).toEqual(["src/pkg"]);
    expect(parseTomlStringArray('[other]\nmembers = ["crates/a"]', workspace, "members")).toEqual([]);
  });

  it("keeps a quoted key segment containing a literal dot as one key", () => {
    const wheel = /^\[tool\.hatch\.build\.targets\.wheel\]$/i;
    expect(parseTomlStringArray('[tool.hatch.build.targets.wheel]\npackages = ["lib/example_pkg"]', wheel, "packages")).toEqual(["lib/example_pkg"]);
    expect(parseTomlStringArray('[ "tool" . hatch . build . targets . wheel ] # comment\npackages = ["lib/example_pkg"]', wheel, "packages")).toEqual(["lib/example_pkg"]);
    expect(parseTomlStringArray('[tool.hatch.build.targets."wheel.extra"]\npackages = ["lib/example_pkg"]', wheel, "packages")).toEqual([]);
    expect(parseTomlStringArray('["tool.hatch.build.targets.wheel"]\npackages = ["lib/example_pkg"]', wheel, "packages")).toEqual([]);
    expect(parseTomlStringArray("[tool.'hatch.build'.targets.wheel]\npackages = [\"lib/example_pkg\"]", wheel, "packages")).toEqual([]);
  });

  it("reads Cargo workspace members and exclude in the spaced and quoted spellings", () => {
    const roots: string[] = [];
    const fixture = (cargoToml: string) => {
      const root = mkdtempSync(join(tmpdir(), "toml-cargo-"));
      roots.push(root);
      mkdirSync(join(root, "crates/a"), { recursive: true });
      mkdirSync(join(root, "crates/b"), { recursive: true });
      writeFileSync(join(root, "Cargo.toml"), cargoToml);
      return root;
    };
    try {
      expect([...cargoWorkspaceMemberDirs(fixture('[ workspace ]\nmembers = ["crates/a"]'))]).toEqual(["crates/a"]);
      expect([...cargoWorkspaceMemberDirs(fixture('[\"workspace\"]\n\'members\' = ["crates/a"]'))]).toEqual(["crates/a"]);
      expect([...cargoWorkspaceMemberDirs(fixture('[workspace]\nmembers = ["crates/*"]\n"exclude" = ["crates/b"]'))]).toEqual(["crates/a"]);
    } finally {
      roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
    }
  });
});
