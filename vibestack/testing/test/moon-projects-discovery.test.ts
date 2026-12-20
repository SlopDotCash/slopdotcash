import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("moon projects discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers moon projects from .moon/workspace.yml and ignores commented projects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-"));
    try {
      for (const mod of ["one", "two", "ghost"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects:\n  one: 'libs/one'\n  two: 'libs/two'\n  # ghost: 'libs/ghost'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, ".moon"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
