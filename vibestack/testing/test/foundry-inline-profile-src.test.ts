import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("foundry inline profile src (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("reads src from an inline-table default profile instead of falling back to src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts", out = "out" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "ci"), { recursive: true });
      fs.writeFileSync(path.join(root, "ci", "D.sol"), "contract D {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { ci = { src = "ci" }, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "ci-src"), { recursive: true });
      fs.writeFileSync(path.join(root, "ci-src", "E.sol"), "contract E {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { ci = { src = "ci-src" }, src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { ci = { src = "ci-src" }, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default.src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts/../contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts/../contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "' + path.join(root, "contracts") + '" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = "ci"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n[profile.ci]\nsrc = "ci"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "ci", "F.sol"), "contract F {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = "ci"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "contracts"\n[profile.ci]\nsrc = "ci"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "\\u0063ontracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), "profile = { 'default' = { \"src\" = \"contracts\" } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nprofile.default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nprofile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nprofile.default = { src = "ci" }\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads quoted profile keys and survives an escaped triple quote before src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-quoted-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), "'profile'.\"default\" = { src = \"contracts\" }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), "[profile.default]\n\"src\" = \"\\u0063ontracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { note = """a \\""" } still a string""", src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile.default"]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), "['profile.default']\nsrc = \"contracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile"."default"]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
