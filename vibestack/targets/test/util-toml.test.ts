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

  it("reads arrays under section headers spaced the way TOML allows", () => {
    expect(parseTomlStringArray('[ workspace ]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray("[\tworkspace\t]\nmembers = [\"crates/a\"]", workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray('[ tool . setuptools ]\npackages = ["src"]', /^\[tool\.setuptools\]$/i, "packages")).toEqual(["src"]);
    expect(parseTomlStringArray('[ workspace . metadata ]\nmembers = ["crates/x"]\n[workspace]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray('[ "my section" ]
members = ["crates/x"]', workspace, "members")).toEqual([]);
    expect(parseTomlStringArray('["workspace"]\nmembers = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
    expect(parseTomlStringArray("[ 'tool' . \"setuptools\" ]\npackages = [\"src\"]", /^\[tool\.setuptools\]$/i, "packages")).toEqual(["src"]);
    expect(parseTomlStringArray('[workspace]\n"members" = ["crates/a"]', workspace, "members")).toEqual(["crates/a"]);
  });

  it("does not treat headers inside multiline strings as section headers", () => {
    expect(parseTomlStringArray('[tool]\ndescription = """\n[workspace]\nmembers = ["evil"]\n"""\n[workspace]\nmembers = ["real"]', workspace, "members")).toEqual(["real"]);
    expect(parseTomlStringArray("[workspace]\ndescription = '''\n[other]\nmembers = [\"evil\"]\n'''\nmembers = [\"real\"]", workspace, "members")).toEqual(["real"]);
    expect(parseTomlStringArray('[workspace]\nmembers = [\n"""\n[other]\n""",\n"crates/a",\n]', workspace, "members")).toEqual(["[other]", "crates/a"]);
  });
});

describe("readRawCargoPackageName", () => {
  it("reads the name under a spaced [ package ] header", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-toml-"));
    const cargo = path.join(dir, "Cargo.toml");
    fs.writeFileSync(cargo, '[ package ]\nname = "foo-bar"\n');
    expect(readRawCargoPackageName(cargo)).toBe("foo-bar");
    fs.writeFileSync(cargo, '[package]\ndescription = """\n[dependencies]\nname = "evil"\n"""\n"name" = "real-pkg"\n');
    expect(readRawCargoPackageName(cargo)).toBe("real-pkg");
    fs.writeFileSync(cargo, '[tool]\ndescription = """\n[package]\nname = "evil"\n"""\n["package"]\nname = "real2"\n');
    expect(readRawCargoPackageName(cargo)).toBe("real2");
  });
});
