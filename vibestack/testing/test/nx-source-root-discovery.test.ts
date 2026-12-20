import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("nx source root discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Nx projects from workspace.json sourceRoot and root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { one: { root: "libs/one", sourceRoot: "libs/one/src" }, two: { root: "libs/two" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "workspace.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
