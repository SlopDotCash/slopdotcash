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

  it("ignores a nested packages key and an unmatched brace does not swallow following lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-nested-"));
    try {
      for (const dir of ["nested/ghost", "packages/one", "packages/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  packages: [nested/ghost]\npackages: [packages/one]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "foo:\n  packages:\n    - nested/ghost\npackages:\n  - packages/one\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/{literal]\npackages:\n  - packages/two\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
