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
});
