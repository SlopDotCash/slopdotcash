import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("anchor programs discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Anchor program crates under programs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-"));
    try {
      for (const prog of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
