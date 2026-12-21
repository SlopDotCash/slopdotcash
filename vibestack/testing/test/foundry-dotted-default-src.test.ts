import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("foundry dotted default src (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("reads only the default profile dotted src key, not a ci profile or a literal dotted key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-default-"));
    try {
      for (const dir of ["contracts", "ci-src", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.ci.src = "ci-src"\nprofile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '"profile.default".src = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '"profile"."default".\'src\' = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = "ci-src"\nprofile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile.default"]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile"."default"]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = "ci-src"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile]\ndefault.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile]\n"ci".src = "ci-src"\n"default".\'src\' = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not silently pick the first of a duplicated default src, and reads a header trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-duplicate-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "contracts"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n[profile.ci] # ] "quoted"\nsrc = "src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes TOML basic-string escapes in quoted segments and values", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-escape-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\nsrc = "contr\\u0061cts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '["prof\\u0069le"."default"]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '"prof\\u0069le".default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "[profile.default]\nsrc = 'contr\\u0061cts'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
