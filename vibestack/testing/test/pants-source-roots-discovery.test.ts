import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("pants source roots discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Pants source roots from root_patterns in pants.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), "[GLOBAL]\npants_version = \"2.20.0\"\n\n[source]\nroot_patterns = [\n  \"/libs/one\",\n  \"/libs/two\",\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[ source ]\nroot_patterns = [\"/libs/one\", \"/libs/two\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/libs/*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[SOURCE]\nroot_patterns = [\"/libs/one\", \"/libs/two\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"//libs/one\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "pants.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
