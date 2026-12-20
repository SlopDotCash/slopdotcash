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
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
