import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readPnpmWorkspaceDirs } from "../../emulate/registry.ts";

describe("pnpm workspace flow hash pattern (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("keeps a hash and decoded escapes inside quoted flow patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-hash-"));
    try {
      for (const dir of ["packages/#shared/one", 'packages/a"b', "packages/it's", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/#shared/*", "packages/a\\"b", \'packages/it\'\'s\', packages/two] # the real comment\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#shared/one", 'packages/a"b', "packages/it's", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a comma after an escaped single quote and refuses the whole list on an out-of-range code point escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-quote-"));
    try {
      for (const dir of ["packages/it',x", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: [\'packages/it\'\',x\']\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/it',x"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/\\U00110000x", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an unquoted glob class, recovers an unterminated flow, and refuses nested, repeated and badly escaped packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-recover-"));
    try {
      for (const dir of ["packages/a", "packages/b", "packages/two", "packages/three", "packages/four", "nested/ghost", "packages/{literal"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/[ab], packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a", "packages/b", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/two, packages/three\nother: true\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/three", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  packages: [nested/ghost]\npackages: [packages/two]\npackages: [packages/four]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/\\q", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual([]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/{literal\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two", "packages/{literal"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  bar: baz\n  packages: [nested/ghost]\npackages: [packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  bar: baz\n  packages:\n    - nested/ghost\npackages: [packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "items:\n  - name: x\n    packages: [nested/ghost]\npackages: [packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps meaningful spaces inside a quoted flow pattern and ends a flow list before a trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-spaces-"));
    try {
      for (const dir of [" packages/two ", "packages/three", "packages/four", "nested/ghost"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: [" packages/two ", packages/three] # trailing comment\nother: true\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual([" packages/two ", "packages/three"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/three,\n  packages/four] # trailing comment\nfoo:\n  packages: [nested/ghost]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/four", "packages/three"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a colon-hash inside a quoted pattern and a comment after a flow comma", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-colon-hash-"));
    try {
      for (const dir of ["packages/a:#b", "packages/two", "packages/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/a:#b", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a:#b", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/two, # trailing comment\n  packages/three]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/three", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a space-hash inside quoted flow and block patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-space-hash-"));
    try {
      for (const dir of ["pkg #1", "pkg #2"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["pkg #1", "pkg #2"] # the real comment\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["pkg #1", "pkg #2"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "pkg #1"\n  - "pkg #2" # the real comment\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["pkg #1", "pkg #2"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("an unmatched literal brace in flow does not swallow the separator", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-brace-"));
    try {
      for (const dir of ["packages/two", "packages/a/one", "packages/b/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/{literal, packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/{a,b}/one, packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a/one", "packages/b/one", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("strips a comment after a mid-scalar apostrophe in a plain block pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-apostrophe-"));
    try {
      fs.mkdirSync(path.join(root, "a-'b", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "packages", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - a-'b/* # comment\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a-'b/one", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses the whole list on a lone surrogate escape and decodes a surrogate pair in a quoted flow pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-surrogate-"));
    try {
      for (const dir of ["packages/\u{1f600}", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/\\ud83d\\ude00", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two", "packages/\u{1f600}"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/\\ud800x", "packages/\\udc00x", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses malformed flow scalars with an unescaped inner quote", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-malformed-"));
    try {
      for (const dir of ["packages/good/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/good/*", "packages/a"b/*", packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/good/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['packages/good/*', 'packages/c'd/*', packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/good/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a spaced hash inside a quoted flow pattern split across lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-multiline-hash-"));
    try {
      for (const dir of ["a b # c/one", "apps/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['a\n  b # c/*', apps/*]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a b # c/one", "apps/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a spaced hash and comma inside an anchored or tagged quoted flow pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-anchor-"));
    try {
      for (const dir of ["packages/a # b,one", "packages/three # x", "packages/four", "pkg #5"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [&a 'packages/a # b,one', !!str 'packages/three # x', &b packages/four] # the real comment\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a # b,one", "packages/four", "packages/three # x"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - &a 'pkg #5' # the real comment\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["pkg #5"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an anchored or tagged flow sequence and decodes block item escapes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-anchor-"));
    try {
      for (const dir of ["packages/a # b", "packages/c", "packages/it's", 'packages/a"b', "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: &a ['packages/a # b', 'packages/c']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a # b", "packages/c"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: !!seq ['packages/a # b', 'packages/c']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a # b", "packages/c"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/it''s'\n  - \"packages/a\\\"b\"\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(['packages/a"b', "packages/it's"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/\\q"\n  - packages/two\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual([]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("folds an escaped line break inside a flow pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-continuation-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/\\\n  two"]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a packages alias to an anchored flow or block list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-alias-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "defs: &pkgs ['packages/*']\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "defs: &pkgs\n  - 'packages/one'\n  - '!packages/two'\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: *missing\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps unindented flow-sequence entries at column zero", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-unindented-"));
    try {
      for (const dir of ["apps/one", "apps/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [\n'apps/*',\n'libs/*'\n]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "apps/two", "libs/three"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [\n'apps/*',\n]\nother: true\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "apps/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a multiline anchored flow sequence aliased into packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-anchor-multiline-"));
    try {
      fs.mkdirSync(path.join(root, "packages/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "defs: &pkgs [\n  'packages/*',\n]\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("folds an escaped line break inside an aliased flow pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-aliascont-"));
    try {
      fs.mkdirSync(path.join(root, "packages/two"), { recursive: true });
      const patterns = '["packages/' + "\\" + '\n  two"]\n';
      const yaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(yaml, "packages: " + patterns);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(yaml, "defs: &pkgs " + patterns + "packages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a packages key nested under an anchored or tagged mapping nested", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-nestedanchor-"));
    try {
      for (const rel of ["apps/one", "nested/ghost"]) fs.mkdirSync(path.join(root, rel), { recursive: true });
      const yaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(yaml, "foo: &a\n  packages: [nested/ghost]\npackages: [apps/*]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(yaml, "foo: !!map\n  packages: [nested/ghost]\npackages: [apps/*]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a quoted block pattern split across lines at its hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-blockquote-"));
    try {
      for (const dir of ["pkg #1", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'pkg\n    #1'\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two", "pkg #1"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a nested flow sequence instead of reading it as a glob", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-nested-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "done"), { recursive: true });
      fs.mkdirSync(path.join(root, "packages", "two]"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [[packages/one, packages/two], 'packages/done']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/done"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [['packages/one'], 'packages/done']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/done"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a literal bang mid-pattern in flow and block items", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-bang-"));
    try {
      for (const dir of ["libs/rock!'n-roll/one", "libs/two", "libs/skip"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [libs/rock!'n-roll/*, libs/two, '!libs/skip']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/rock!'n-roll/one", "libs/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - libs/rock!'n-roll/* # workspace libraries\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/rock!'n-roll/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a quoted glob character class containing a comma in a flow list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-class-"));
    try {
      for (const dir of ["a", "b", "c"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['[a,b]']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a", "b"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("resolves an anchored scalar aliased into the packages list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-scalar-anchor-"));
    try {
      for (const dir of ["packages/one", "packages/two", "apps/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      const yaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(yaml, "pattern: &p 'packages/*'\npackages:\n  - *p\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(yaml, "pattern: &p 'packages/*'\npackages: [*p, 'apps/*']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/three", "packages/one", "packages/two"]);
      fs.writeFileSync(yaml, "packages:\n  - *missing\n  - 'apps/*'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/three"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("joins a block item double-quoted scalar at an escaped line break without a space", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-blockbreak-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "foo#bar", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/foo\\\n    #bar/*"\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/foo#bar/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ignores a packages header inside another key's block scalar", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-blockscalar-"));
    try {
      for (const dir of ["fake", "real", "also-real"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      const yaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(yaml, "description: |\n  packages:\n    - fake\npackages:\n  - real\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["real"]);
      fs.writeFileSync(yaml, "description: >-\n  packages: [fake]\n\n  still text\npackages: [real, also-real]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["also-real", "real"]);
      fs.writeFileSync(yaml, "packages:\n  - |\n    fake\n  - real\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["real"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not end a multi-line flow list at an unquoted glob class", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-globclass-"));
    try {
      for (const dir of ["packages/a", "packages/b", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/two,\n  packages/[ab]\n]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a", "packages/b", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves an anchor-before-tag anchored sequence aliased into packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-anchortag-"));
    try {
      fs.mkdirSync(path.join(root, "a#b"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "defs: &x !!seq\n  - 'a#b'\npackages: *x\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a#b"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "defs: &x !!seq ['a#b']\npackages: *x\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a#b"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds branching alias expansion and parses a many-line flow list promptly", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-alias-budget-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      const lines = ["l7: &l7 ['packages/one']"];
      for (let level = 6; level >= 0; level--) {
        lines.push(`l${level}: &l${level} [${Array.from({ length: 20 }, () => `*l${level + 1}`).join(", ")}]`);
      }
      lines.push("packages: *l0");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), lines.join("\n") + "\n");
      let started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      expect(Date.now() - started).toBeLessThan(20000);
      const flow = ["packages: ["];
      for (let i = 0; i < 10000; i++) flow.push(`  'libs/p${i}',`);
      flow.push("  'libs/one',", "]");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), flow.join("\n"));
      started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      expect(Date.now() - started).toBeLessThan(20000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("pins partial discovery from an unterminated flow list at EOF", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpmflow-unterminated-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['libs/one', 'libs/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one", "libs/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a flow sequence on the next indented line under a bare packages header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-nextline-"));
    try {
      for (const dir of ["apps/one", "libs/two", "libs/#three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  ["apps/*", "libs/two", "libs/#three"]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "libs/#three", "libs/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  ["apps/*", # the real comment\n   "libs/two"]\nonlyBuiltDependencies: []\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "libs/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\nother: ["apps/*"]\n');
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("parses an apostrophe-heavy plain flow scalar promptly", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-apostrophe-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [" + "a'".repeat(200000) + ", 'libs/one']\n");
      const started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      expect(Date.now() - started).toBeLessThan(20000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps a quoted bracket comma hash item whole before a trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-bracket-"));
    try {
      for (const dir of ["packages/a]b # c", "packages/d"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: ['packages/a]b # c', 'packages/d'] # comment\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a]b # c", "packages/d"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("returns undefined when pnpm-workspace.yaml is not a readable regular file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-notfile-"));
    try {
      fs.mkdirSync(path.join(root, "pnpm-workspace.yaml"));
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a plain block item apostrophe from opening quote state before a comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-plain-apos-"));
    try {
      fs.mkdirSync(path.join(root, "packages/team 'alpha"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/team 'alpha # team workspace\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/team 'alpha"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
