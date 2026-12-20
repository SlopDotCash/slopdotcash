import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("lerna packages discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Lerna packages and honours negated package patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "lerna.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
