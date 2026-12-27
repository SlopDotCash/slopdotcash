import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTomlStringArray, readRawCargoPackageName } from "../../util.ts";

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
});

describe("readRawCargoPackageName", () => {
  const read = (toml: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-cargo-name-"));
    const file = path.join(dir, "Cargo.toml");
    fs.writeFileSync(file, toml);
    return readRawCargoPackageName(file);
  };

  it("reads the package name from spaced and quoted TOML headers and keys", () => {
    expect(read('[package]\nname = "my-crate"\n')).toBe("my-crate");
    expect(read('[ package ]\nname = "my-crate"\n')).toBe("my-crate");
    expect(read('["package"]\nname = "my-crate"\n')).toBe("my-crate");
    expect(read("[ 'package' ]\n'name' = 'my-crate'\n")).toBe("my-crate");
    expect(read('[package]\n"name" = "my-crate"\n')).toBe("my-crate");
  });

  it("does not treat a differently-cased table as [package]", () => {
    expect(read('[Package]\nname = "my-crate"\n')).toBeUndefined();
    expect(read('[dependencies]\nname = "my-crate"\n')).toBeUndefined();
  });
});
