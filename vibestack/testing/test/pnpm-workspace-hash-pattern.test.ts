import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readPnpmWorkspaceDirs } from "../../emulate/registry.ts";

describe("pnpm workspace hash pattern (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("keeps a hash inside a quoted or plain workspace pattern and still strips real comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-hash-"));
    try {
      for (const dir of ["packages/#team/one", "packages/plain", "packages/#solo", "packages/it's/one", 'packages/a"b/one', "packages/it's #team/one", 'packages/it"s #team/one']) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'packages/#team/*'\n  - packages/plain # the plain one\n  - packages/#solo\n  - packages/it's/* # team apps\n  - packages/a\"b/* # team apps\n  - 'packages/it''s #team/*' # escaped quote\n  - \"packages/it\\\"s #team/*\" # escaped double quote\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/#solo", "packages/#team/one", 'packages/a"b/one', 'packages/it"s #team/one', "packages/it's #team/one", "packages/it's/one", "packages/plain"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
