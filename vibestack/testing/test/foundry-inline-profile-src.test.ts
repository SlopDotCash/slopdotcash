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
  it("ignores a fake profile inside a multiline string or array value before the real one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-decoy-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(root, "evil", `E${i}.sol`), "contract E {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'note = """\n[profile.default]\nsrc = "evil"\n"""\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'note = """\nprofile = { default = { src = "evil" } }\n"""\nprofile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'notes = ["""\n[profile.default]\nsrc = "evil"\n"""]\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'note = """\n[profile.default]\nsrc = "evil"\n"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads [profile] default inline table and profile.default.src, and refuses an escaping src symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-forms-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-outside-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile]\ndefault = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(outside, "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(outside, "B.sol"), "contract B {}\n");
      fs.rmSync(path.join(root, "contracts"), { recursive: true, force: true });
      fs.symlinkSync(outside, path.join(root, "contracts"), "dir");
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads src = \".\" as sources at the project root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-root-src-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\nsrc = "."\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(toml, 'profile = { default = { src = "." } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an escaped quoted inline-table key for default and src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-escaped-key-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { "def\\u0061ult" = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { default = { "sr\\u0063" = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { "def\\uD800ault" = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a triple-quoted src in the section and dotted forms", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-triple-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = """contracts"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), "[profile.default]\nsrc = " + "'".repeat(3) + "contracts" + "'".repeat(3) + "\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = """contracts"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = """\ncontracts\n"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an escaped quoted top-level profile key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-escaped-top-key-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '"prof\\u0069le".default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '"prof\\u0069le" = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '"prof\\u0069le".default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '"prof\\u0069lx".default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a foundry.toml symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const manifest = '[profile.default]\nsrc = "contracts"\n';
      fs.writeFileSync(path.join(outside, "foundry.toml"), manifest);
      fs.symlinkSync(path.join(outside, "foundry.toml"), path.join(root, "foundry.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "foundry.toml"));
      fs.writeFileSync(path.join(root, "foundry-manifest.toml"), manifest);
      fs.symlinkSync(path.join(root, "foundry-manifest.toml"), path.join(root, "foundry.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads an inline profile key spelled with uppercase hex escapes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-upperhex-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "foundry.toml"), "\"prof\\u0069le\" = { default = { src = \"contracts\" } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "contracts", "Extra.sol"), "contract Extra {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "cont\\qracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts\\uD800" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses an inline default profile whose src key is duplicated", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-dup-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts", src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts" }, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an inline src written as a multiline string with a line-ending backslash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-cont-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = """con\\\ntracts""" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = """\ncontracts""" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("foundry nested array before profile (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a nested array element line is not a table header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-nested-array-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'extra_output = [\n  ["abi"]\n]\nprofile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nextra_output = [\n  ["abi"]\n]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a src key or profile.default header duplicated in the section form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-section-dup-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a duplicate inline key whose first value is non-string as a duplicate (numeric first value)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-dup-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = 123, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = ["contracts"], src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = 123, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a duplicate inline key whose first value is non-string as a duplicate (array first value)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-dup-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = 123, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = ["contracts"], src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = 123, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a duplicate inline key whose first value is non-string as a duplicate (numeric default first value)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-dup-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = 123, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = ["contracts"], src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = 123, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an escaped quoted key in the profile section form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-escaped-section-key-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile]\n"def\\u0061ult" = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile]\n"def\\u0061ult"."sr\\u0063" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile.default]\n"sr\\u0063" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile]\n"def\\u0061ulx" = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a dotted redefinition of an inline default table as a duplicate", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-dup-"));
    try {
      for (const dir of ["contracts", "other", "src"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "other", "D.sol"), "contract D {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" }, default.src = "other" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default.src = "other", default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default.src = "contracts", default.out = "out" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not adopt a root src key when a profile form carries no src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-root-src-"));
    try {
      for (const dir of ["evil", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "evil", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "evil"\nprofile = { default = { } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "evil"\nprofile = { other = { } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "evil"\n[profile]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back to src when an inline profile is duplicated by a profile section", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-dup-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { src = "contracts" }\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n[profile]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads profile sections after a quoted key containing a bracket", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-bracketkey-"));
    try {
      for (const dir of ["contracts", "src", "ci"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '"note[" = 1\n[profile.ci]\nsrc = "ci"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "'note[' = 1\n[profile.default]\nsrc = \"contracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read a quoted dotted inline key as a dotted path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-quoteddot-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Vault.sol"), "contract Vault {}\n");
      }
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { "default.src" = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default.src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "src"), { recursive: true, force: true });
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { "default.src" = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a dotted default profile beside a sibling ci header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-sibling-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contracts" }\n[profile.ci]\nsrc = "src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "contracts"\n[profile.ci]\nsrc = "src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contracts" }\n[profile.default]\nsrc = "src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses duplicated or redefining top-level dotted profile src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-1834-"));
    try {
      for (const dir of ["contracts", "src", "other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts/B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "contracts"\nprofile.default.src = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contracts" }\nprofile.default.src = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses duplicated default definitions under [profile] and escaped-key profile sections", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-2334-"));
    try {
      for (const dir of ["contracts", "src", "other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts/B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile]\ndefault = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile]\ndefault = { src = "contracts" }\ndefault = { src = "other" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile]\ndefault.src = "contracts"\ndefault.src = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile]\ndefault = { src = "contracts" }\ndefault.src = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n["prof\\u0069le".default]\nsrc = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { src = "contracts" }\n[profile."def\\u0061ult"]\nsrc = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads src from an inline profile table with tens of thousands of entries", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-many-entries-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const entries = Array.from({ length: 30000 }, (_, i) => `k${i}=1`).join(", ");
      fs.writeFileSync(path.join(root, "foundry.toml"),
        `[profile]\ndefault = { src = "contracts", ${entries} }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a profile nested inside a multiline inline table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-nested-profile-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'x = {\n  profile = { default = { src = "contracts" } }\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'x = {\n  profile = { default = { src = "ghost" } }\n}\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'x = [\n  { profile = { default = { src = "contracts" } } },\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("decodes the TOML 1.1 hex escape in an inline profile src value and key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-hex-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contr\\x61cts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { "s\\x72c" = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contr\\x6gcts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized foundry.toml for an inline profile src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-oversized-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const body = 'profile = { default = { src = "contracts" } }\n';
      fs.writeFileSync(path.join(root, "foundry.toml"), body);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads an inline profile src past a long earlier inline entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-long-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const pad = "x".repeat(300000);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        `profile = { default = { note = "${pad}", src = "contracts" } }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("stays fast with many table headers near the size cap", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-many-headers-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const headers = Array.from({ length: 10000 }, (_, i) => `[x${i}]`).join("\n");
      fs.writeFileSync(path.join(root, "foundry.toml"),
        `${headers}\n[profile.default]\nsrc = "contracts"\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads src from a profile key spelled with a TOML hex escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-hexkey-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '"pro\\x66ile" = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '"pro\\x66ile"."def\\x61ult" = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default."s\\x72c" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("falls back to src when default is defined under [profile] and again as [profile.default]", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dup-profile-"));
    try {
      for (const [dir, count] of [["contracts", 2], ["other", 3], ["src", 1]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `F${i}.sol`), "contract F {}\n");
      }
      fs.writeFileSync(path.join(root, "foundry.toml"),
        '[profile]\ndefault = { src = "contracts" }\n[profile.default]\nsrc = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        '[profile]\ndefault.src = "contracts"\n[profile.default]\nsrc = "other"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        '[profile]\nci = { src = "other" }\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores braces inside a quoted key before the inline profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-quoted-brace-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '"x{" = 1\nprofile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '"x(y" = 1\nprofile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not collapse an escaped backslash before a newline in a multiline src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-escbs-"));
    try {
      fs.mkdirSync(path.join(root, "contractsfoo"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contractsfoo", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contractsfoo", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = """contracts\\\\\nu0066oo""" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back to src when the top-level profile definition itself is duplicated", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dup-toplevel-"));
    try {
      for (const [dir, count] of [["contracts", 2], ["other", 3], ["src", 1]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `F${i}.sol`), "contract F {}\n");
      }
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile = { default = { src = "contracts" } }\nprofile = { default = { src = "other" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile = { default = { src = "contracts" } }\nprofile.default = { src = "other" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile.default = { src = "contracts" }\nprofile.default = { src = "other" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
