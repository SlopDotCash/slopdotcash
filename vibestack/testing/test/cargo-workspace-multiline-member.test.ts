import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";
import { parseTomlStringArray } from "../../util.ts";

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
  it("refuses invalid escapes and only collapses a line-ending backslash that is not itself escaped", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-escape-"));
    try {
      for (const crate of ["one", "bad/q", "bad2/ud800", "two/three", "fourfive", "ok"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), [
        "[workspace]",
        "members = [",
        '  """crates/one""",',
        '  """crates/bad\\q""",',
        '  "crates/bad2\\ud800",',
        '  """crates/two\\\\',
        'three""",',
        '  """crates/four\\',
        '   five""",',
        '  { note = "a#b" },',
        '  "crates/ok",',
        "]",
        "",
      ].join("\n"));
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/fourfive", "crates/ok", "crates/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not end a multi-line basic member at an escaped triple quote", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-multiline-"));
    try {
      for (const crate of ['a"""b', 'e"', "plain"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), [
        "[workspace]",
        "members = [",
        '  """crates/a\\"""b""",',
        '  """crates/e\\"""",',
        '  "crates/plain",',
        "]",
        "",
      ].join("\n"));
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(['crates/a"""b', 'crates/e"', "crates/plain"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a quoted members key in the workspace table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quoted-key-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "one", "src", "lib.rs"), "pub fn x() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\n"members" = ["crates/one"]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/one"]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\n'members' = ['crates/one']\n");
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads members under a quoted workspace table header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quoted-table-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "crates", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"), '["workspace"]\nmembers = ["""crates/one"""]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/one"]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), "['workspace']\nmembers = ['crates/two']\n");
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("treats the workspace table name as case-sensitive", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-case-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[Workspace]\nmembers = ["crates/one"]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual([]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/one"]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads the same multi-line members through the shared QA TOML array parser", () => {
    const text = '[workspace]\nmembers = ["""crates/\\\n    app""", """crates/\\\n    api"""]\n';
    expect(parseTomlStringArray(text, /^\[workspace\]$/i, "members").sort()).toEqual(["crates/api", "crates/app"]);
    const plain = '[workspace]\nmembers = ["crates/app", "crates/api"]\n';
    expect(parseTomlStringArray(plain, /^\[workspace\]$/i, "members").sort()).toEqual(["crates/api", "crates/app"]);
  });
  it("reads an escaped quoted workspace table and member keys", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-escaped-key-"));
    try {
      for (const crate of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "crates", crate), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '["work\\u0073pace"]\n"memb\\u0065rs" = ["crates/*"]\n"excl\\u0075de" = ["crates/skip"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/one", "crates/two"]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), '["work\\u0073pacex"]\nmembers = ["crates/*"]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads multi-line members containing a hash or closing bracket through the shared QA parser", () => {
    const text = '[workspace]\nmembers = ["""crates/a#b""", """crates/c]d""", "crates/plain"]\n';
    expect(parseTomlStringArray(text, /^\[workspace\]$/i, "members").sort()).toEqual(["crates/a#b", "crates/c]d", "crates/plain"]);
  });
  it("keeps the trailing newline of a multi-line value in the shared parser", () => {
    const text = "[workspace]\nmembers = ['''\ncrates/two\n''']\n";
    expect(parseTomlStringArray(text, /^\[workspace\]$/, "members")).toEqual(["crates/two"]);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-trailing-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\nmembers = ['''\ncrates/two\n''']\n");
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores strings inside inline tables in the shared parser", () => {
    const text = '[workspace]\nmembers = [{ note = "crates/fake" }, "crates/ok", ["crates/nested"]]\n';
    expect(parseTomlStringArray(text, /^\[workspace\]$/, "members")).toEqual(["crates/ok"]);
  });
  it("ignores nested strings in the config parser", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-nested-config-"));
    try {
      for (const rel of ["crates/ok", "crates/nested", "crates/fake"]) fs.mkdirSync(path.join(root, rel), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"),
        '[workspace]\nmembers = [{ note = "crates/fake" }, "crates/ok", ["crates/nested"]]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/ok"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps members after brackets inside nested strings in both parsers", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-nested-bracket-"));
    try {
    fs.mkdirSync(path.join(root, "crates", "ok"), { recursive: true });
    for (const members of ['[{ note = "a[b" }, "crates/ok"]', '[["a["], "crates/ok"]', '[{ note = "a]b{c" }, "crates/ok"]']) {
      const text = `[workspace]\nmembers = ${members}\n`;
      expect(parseTomlStringArray(text, /^\[workspace\]$/, "members")).toEqual(["crates/ok"]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), text);
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/ok"]);
    }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("preserves a trailing space inside a quoted member and exclude path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-trailing-space-"));
    try {
      for (const rel of ["crates/one ", "crates/two "]) fs.mkdirSync(path.join(root, rel), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/one ", "crates/two "]\nexclude = ["crates/two "]\n');
      expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/one "]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
