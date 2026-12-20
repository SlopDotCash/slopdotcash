import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("hardhat sources discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers the Hardhat sources directory from paths.sources and defaults to contracts", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-hardhat-"));
    try {
      for (const dir of ["contracts", "old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "// paths: { sources: \"./old\" }\nexport default { paths: { sources: \"./contracts\" } };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "hardhat.config.ts"), "export default { solidity: \"0.8.24\" };\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "hardhat.config.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
