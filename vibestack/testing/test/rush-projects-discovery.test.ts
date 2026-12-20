import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("rush projects discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Rush projects from projectFolder entries in a commented rush.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), "{\n  // Rush allows comments in rush.json\n  \"projects\": [\n    { \"packageName\": \"one\", \"projectFolder\": \"libs/one\" },\n    { \"packageName\": \"two\", \"projectFolder\": \"libs/two\" }\n  ]\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
