import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices, readPnpmWorkspaceDirs } from "../../emulate/registry.ts";

describe("pnpm workspace flow packages", () => {
  it("reads a flow-style packages list with a brace glob and a quoted key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-flow-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "packages", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "packages", pkg, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["packages/{one,two}", "!packages/two"]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), '"packages": ["packages/*", "!packages/skip"]\n');
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one", "packages/two"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [\n  'packages/{one,skip}',\n  '!packages/skip',\n]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "packages", "o'brien", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages: [packages/o'brien, packages/two]\n");
      expect(readPnpmWorkspaceDirs(root)).toEqual(["packages/o'brien", "packages/two"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
