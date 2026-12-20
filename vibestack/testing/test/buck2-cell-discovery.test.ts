import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("buck2 cell discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Buck2 cells declared in .buckconfig", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n  two = libs/two\n  # old = libs/old\n\n[parser]\n  target_platform_detector_spec = target:root//...\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, ".buckconfig"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
