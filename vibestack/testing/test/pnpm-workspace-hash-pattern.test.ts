import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readPnpmWorkspaceDirs } from "../../emulate/registry.ts";

describe("pnpm workspace hash pattern (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("keeps a hash inside a quoted or plain workspace pattern and still strips real comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-"));
    try {
      for (const dir of ["packages/#team/one", "packages/plain", "packages/#solo", "packages/it's/one", 'packages/a"b/one', "packages/it's #team/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/#team/*'\n  - packages/plain # the plain one\n  - packages/#solo\n  - packages/it's/* # team apps\n  - packages/a\"b/* # team apps\n  - 'packages/it''s #team/*' # escaped quote\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#solo", "packages/#team/one", 'packages/a"b/one', "packages/it's #team/one", "packages/it's/one", "packages/plain"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("unescapes double-quoted patterns and reads flow-style packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-flow-"));
    try {
      for (const dir of ['packages/it"s #team/one', "packages/#flow/one", "packages/#flow/skip", 'packages/flow"q/one', "packages/plain #solo"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/it\\"s #team/*"\n  - packages/plain #solo\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(['packages/it"s #team/one']);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['packages/#flow/*', \"packages/flow\\\"q/*\", '!packages/#flow/skip'] # flow\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#flow/one", 'packages/flow"q/one']);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [\n  'packages/#flow/*',\n  '!packages/#flow/skip',\n]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#flow/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses invalid escapes and malformed quoted scalars instead of rewriting them", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-invalid-"));
    try {
      for (const dir of ["packages/one", "packages/skip", "packages/done"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/*'\n  - '!packages/skip'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/done", "packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/\\done"\n  - "packages/\\uD800x"\n  - "packages/\\U00110000"\n  - "packages/one"junk\n  - packages/one\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [['packages/one'], 'packages/done']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/done"]);
      for (const dir of ["packages/it'junk/one", 'packages/a"b/one']) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/it'junk/*'\n  - \"packages/a\"b/*\"\n  - packages/one\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a nested packages flow key and an unmatched brace in a pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-flow-"));
    try {
      for (const rel of ["libs/one", "libs/two", "nested/ghost"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  packages: [nested/ghost]\npackages: [libs/one]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [libs/{literal, libs/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an indented root packages key in block and flow form, nested stays ignored", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-indent-"));
    try {
      for (const rel of ["packages/one", "packages/two", "nested/ghost", "libs/one"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "  packages:\n    - 'packages/one'\n    - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "  packages: ['packages/one', 'packages/two']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "  foo:\n    packages: [nested/ghost]\n  packages: [libs/one]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "  foo: bar\n  packages:\n    - packages/one\n  other: baz\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a block sequence at the same indent as the packages key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-same-indent-"));
    try {
      for (const rel of ["packages/#team/one", "packages/two", "other/ghost"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n- 'packages/#team/*'\n- packages/two\nother:\n- other/ghost\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#team/one", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a quoted packages key in block and flow form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-quoted-key-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "packages", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "packages", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "\"packages\":\n  - 'packages/*'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "'packages': [\"packages/*\"]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a duplicate packages key instead of picking one, and honours an empty list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-dupe-"));
    try {
      for (const dir of ["packages/one", "libs/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'libs/*'\npackages:\n  - 'packages/one'\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['libs/*']\npackages: []\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: []\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - '!packages/one'\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['packages/one'\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a comment after a dash-apostrophe plain scalar name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-dash-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "rock-'n-roll", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/rock-'n-roll/* # web tools\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/rock-'n-roll/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads anchors, tags and aliases on the packages value and drops an unterminated flow", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-anchor-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: &pkgs ['packages/one', 'packages/two']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: !!seq ['packages/one']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - &one 'packages/one'\n  - *one\n  - !!str 'packages/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['packages/one', 'packages/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a quoted glob starting with a brace or bracket", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-quoted-brace-"));
    try {
      for (const dir of ["apps/one", "packages/two", "a/one", "b/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - '{apps,packages}/*'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not recurse forever on an anchored scalar whose value starts with an alias marker", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-anchor-alias-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - &one '*one'\n  - *one\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves an alias as the whole packages value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-packages-alias-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "defs: &pkgs ['packages/one']\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "defs: &pkgs\n  - packages/one\n  - '!packages/skip'\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a hash inside an anchored or tagged quoted pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-anchor-"));
    try {
      for (const dir of ["packages/ #foo/one", "packages/ #bar/two", "packages/plain"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - &a 'packages/ #foo/*'\n  - !!str 'packages/ #bar/*'\n  - packages/plain # real comment\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/ #bar/two", "packages/ #foo/one", "packages/plain"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("strips tag and anchor prefixes in either order", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-tag-anchor-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - !!str &a 'packages/one'\n  - &b !!str 'packages/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: !!seq &pkgs\n  - packages/one\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: !!seq &pkgs ['packages/one', 'packages/two']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a spaced hash inside a quoted flow pattern split across lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-multiline-"));
    try {
      for (const dir of ["a b # c/one", "apps/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: ['a\n  b # c/*', apps/*]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["a b # c/one", "apps/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("stores an anchor on a block or flow list under another key for a packages alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-packages-anchor-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: &pkgs\n  - packages/one\n  - packages/two\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: &pkgs ['packages/one', 'packages/two']\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves an alias to an anchored scalar under another key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-scalar-anchor-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: &one 'packages/one'\npackages:\n  - *one\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: !!str &two libs/two\npackages: [*two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("folds a block-list multiline quoted pattern instead of dropping it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-block-multiline-"));
    try {
      for (const dir of ["packages/ #team/one", "packages/two", "packages/ #solo/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/\n    #team/*"\n  - packages/two\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/ #team/one", "packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/\n    #solo/*'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/ #solo/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses an unterminated quoted block item instead of returning a partial list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-unterminated-block-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "packages", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/one\n  - 'packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - packages/one\n  - "packages/two\n');
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - packages/one\n  - 'packages/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an escaped double-quoted packages key in block, flow and alias form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-escaped-key-"));
    try {
      for (const dir of ["packages/one", "packages/two", "packages/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), '"pack\\u0061ges":\n  - packages/one\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), '"pack\\u0061ges": [packages/two]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "defs: &pkgs ['packages/three']\n\"pack\\u0061ges\": *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/three"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a bare dash item with the scalar on the next line", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-baredash-"));
    try {
      for (const dir of ["apps/one", "apps/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  -\n    'apps/*'\n  - libs/three\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one", "apps/two", "libs/three"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - # first\n    apps/*\n  -\n    '!apps/two'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a quoted balanced-brace glob in flow form, and an unbalanced quoted brace does not break a plain brace glob", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-brace-"));
    try {
      for (const dir of ["packages/a/one", "packages/b/one", "apps/web", "packages/{a", "libs/x/one", "libs/y/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/{a,b}/*", "apps/*"]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/web", "packages/a/one", "packages/b/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/{a", libs/{x,y}/*]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/x/one", "libs/y/one", "packages/{a"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("stores a multiline anchored flow list under another key for a packages alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-anchor-flow-multi-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: &pkgs ['packages/one',\n  'packages/two']\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves an anchored alias item in the packages list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-anchored-alias-"));
    try {
      for (const dir of ["packages/one", "packages/two"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "shared: &pkgs ['packages/one', 'packages/two']\npackages:\n  - &again *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps an escaped backslash before a folded line break, not a continuation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-escaped-fold-"));
    try {
      for (const dir of ["crates/ foo/one", "crates/foo/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "crates\\\\\n    foo/*"\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["crates/ foo/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "crates/\\\n    foo/*"\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["crates/foo/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("registers a tag-then-anchor definition in block and flow form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-taganchor-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      const yaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(yaml, "defs: !!seq &pkgs\n  - libs/*\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      fs.writeFileSync(yaml, "defs: !!seq &pkgs [libs/*]\npackages: *pkgs\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads packages from a root flow mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-rootflow-"));
    try {
      for (const dir of ["apps/one", "apps/skip"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "{packages: ['apps/*', '!apps/skip']}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "{packages: [\n  'apps/*',\n  '!apps/skip',\n]}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "{\n  packages: ['apps/*', '!apps/skip']\n}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read packages nested inside a root flow mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-nested-"));
    try {
      fs.mkdirSync(path.join(root, "evil", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "apps", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "{\n  nested: {\n    packages: ['evil/*']\n  }\n}\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "{\n  packages: ['apps/*']\n}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a literal bang mid-pattern and reads packages after another root flow key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-bang-"));
    try {
      for (const dir of ["libs/rock!'n-roll/one", "libs/two", "libs/skip"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - libs/rock!'n-roll/* # workspace libraries\n  - '!libs/skip'\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/rock!'n-roll/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "{catalog: {}, packages: ['libs/two', '!libs/skip']}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads packages after a plain apostrophe scalar in a root flow mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-rootflow-apos-"));
    try {
      fs.mkdirSync(path.join(root, "apps", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "{\n  config: { note: it's },\n  packages: ['apps/*']\n}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        '{\n  config: { note: say "hi },\n  packages: [\'apps/*\']\n}\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses a duplicate packages key inside one root flow mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-dupflow-"));
    try {
      for (const dir of ["apps/one", "libs/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "{packages: ['apps/*']}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "{packages: ['apps/*'], packages: ['libs/*']}\n");
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads a flow sequence written as the indented value on the next line", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-nextflow-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/skip"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  [libs/one, libs/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one", "libs/two"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: &pkgs\n  [libs/one,\n   '!libs/skip']\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps meaningful spaces inside a quoted block pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-spaces-"));
    try {
      for (const dir of [" packages/one ", " packages/two ", "packages/three", " packages/skip "]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - ' packages/one '\n  - \" packages/two \"\n  - packages/three\n  - '! packages/skip '\n  - ' packages/skip '\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual([" packages/one ", " packages/two ", "packages/three"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("parses a many-line flow list promptly instead of rescanning it per line", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-many-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      const lines = ["packages: ["];
      for (let i = 0; i < 8000; i++) lines.push(`  'libs/p${i}',`);
      lines.push("  'libs/one',", "]");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), lines.join("\n"));
      const started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      expect(Date.now() - started).toBeLessThan(4000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("decodes a surrogate pair in a quoted pattern and refuses a lone surrogate", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-surrogate-"));
    try {
      for (const dir of ["packages/\u{1f600}", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/\\ud83d\\ude00"\n  - packages/two\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two", "packages/\u{1f600}"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/\\ud800x"\n  - "packages/\\udc00x"\n  - packages/two\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds the flow-item look-back on a long apostrophe-dense flow item", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-lookback-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      const dense = "a'".repeat(200000);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages: [!" + dense + ", 'packages/one']\n");
      const started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds branching alias expansion instead of expanding it exponentially", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-alias-budget-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      const lines = ["l7: &l7 ['packages/one']"];
      for (let level = 6; level >= 0; level--) {
        lines.push(`l${level}: &l${level} [${Array.from({ length: 20 }, () => `*l${level + 1}`).join(", ")}]`);
      }
      lines.push("packages: *l0");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), lines.join("\n") + "\n");
      const started = Date.now();
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("pins the 1 MiB workspace file and 4096-char pattern boundaries", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpmhash-bounds-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export {};\n");
      const head = "packages:\n  - 'libs/one'\n";
      const pad = (total: number): string => head + "#" + "x".repeat(total - head.length - 2) + "\n";
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), pad(1048576));
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), pad(1048577));
      expect(readPnpmWorkspaceDirs(root)).toBeUndefined();
      const longPat = "libs/" + "a".repeat(4092);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        `packages:\n  - '${longPat}'\n  - 'libs/one'\n`);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["libs/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("decodes the YAML NEL and escape double-quoted escapes to their characters", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-nel-"));
    try {
      for (const dir of ["packages/a\u0085b/one", "packages/a\u001bb/one", "packages/a^Eb/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/a\\Nb/*"\n  - "packages/a\\eb/*"\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/a\u001bb/one", "packages/a\u0085b/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a large anchored packages list through its alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-anchor-large-"));
    try {
      for (const dir of ["pkgs/one/src", "pkgs/two/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, dir, "..", "package.json"), "{}\n");
      }
      const items = Array.from({ length: 3000 }, (_, i) => `  - 'pkgs/ghost${i}'`).join("\n");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        `shared: &shared\n${items}\n  - 'pkgs/one'\npackages:\n  - *shared\n  - 'pkgs/two'\n`);
      expect(readPnpmWorkspaceDirs(root)).toEqual(["pkgs/one", "pkgs/two"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads packages after a quoted flow-mapping key containing a hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-flow-key-"));
    try {
      fs.mkdirSync(path.join(root, "apps", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        '{"note #1": "x", "packages": ["apps/*"]}\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "{'note #1': 'x', 'packages': ['apps/*']}\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/one"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
