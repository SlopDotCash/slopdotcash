import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("foundry quoted src key", () => {
  it("reads a quoted or dotted src key in foundry.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-quoted-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\n"src" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default."src" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), "profile.default.src = 'contracts'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '\"profile\".\"default\".\'src\' = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      for (const decoy of ["ci-src", "tooling-src", "literal-key-src"]) {
        fs.mkdirSync(path.join(root, decoy), { recursive: true });
        fs.writeFileSync(path.join(root, decoy, "B.sol"), "contract B {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "A2.sol"), "contract A2 {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.ci.src = "ci-src"\ntooling.src = "tooling-src"\n"profile.default".src = "literal-key-src"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
