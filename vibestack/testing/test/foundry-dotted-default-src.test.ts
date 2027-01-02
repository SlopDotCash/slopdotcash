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
  it("does not attribute a ci inline-table src to a src-less default inline table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-inline-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default = { optimizer = true }, ci = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile]\ndefault = { optimizer = true }\nci = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { ci = { src = "src" }, default = { optimizer = true, src = "contracts" } }\n');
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
  it("reads quoted src values with the other quote inside and refuses escaping src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-quotes-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-outside-"));
    try {
      for (const rel of ["it's", 'a"b', "contracts", "src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\nsrc = "it\'s"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, "[profile.default]\nsrc = 'a\"b'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.src = "../../outside"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(outside, "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(outside, "B.sol"), "contract B {}\n");
      fs.rmSync(path.join(root, "contracts"), { recursive: true, force: true });
      fs.symlinkSync(outside, path.join(root, "contracts"), "dir");
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads uppercase-hex and long-form escapes in a dotted key and ignores a fake section in a multiline string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-multiline-"));
    try {
      for (const dir of ["contracts", "src", "evil"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "evil", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "evil", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '"pr\\u006Ffile".default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '"pr\\U0000006Ffile".default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'note = """\n[profile.default]\nsrc = "evil"\n"""\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "note = \u0027\u0027\u0027\n[profile.default]\nsrc = \"evil\"\n\u0027\u0027\u0027\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads src from an inline-table default profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-table-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile]\ndefault = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default = { out = "artifacts}old", src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile]\ndefault = { out = "artifacts}old", src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { ci = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads profile.default and profile inline tables that set src through a dotted key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-inline-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default.src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses Windows-style escaping and drive-relative src, and pins array-of-tables and duplicate top-level src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-windows-"));
    try {
      for (const dir of ["contracts", "other/sub", "src", "C:contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "other", "sub", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "C:contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, "profile.default.src = '..\\outside'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.src = "..\\\\outside"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, "profile.default.src = 'contracts\\..\\..\\outside'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, "profile.default.src = 'other\\sub'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default.src = "C:contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[[profile.default]]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'src = "contracts"\nsrc = "src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'src = "src"\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins non-profile bare src, mixed quoting, duplicate invalid src, and a symlinked src escaping the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-pins-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-outside-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[rpc_endpoints]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, "profile.'default'.src = \"contracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "'profile'.default.src = \"contracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default.src = "../x"\nprofile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(outside, "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(outside, "B.sol"), "contract B {}\n");
      fs.rmSync(path.join(root, "contracts"), { recursive: true });
      fs.symlinkSync(outside, path.join(root, "contracts"), "dir");
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not match the default suffix of a ci-default inline profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-ci-default-"));
    try {
      for (const dir of ["src", "ci-src", "contracts"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "ci-src", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { ci-default = { src = "ci-src" }, default = { optimizer = true } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { ci-default.src = "ci-src", default.optimizer = true }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { ci-default = { src = "ci-src" }, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default = { xsrc = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.x-src = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default.x-src = "ci-src", default.optimizer = true }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile]\ndefault.x-src = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { x-src = "ci-src" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { x-src = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { ci.default = { src = "ci-src" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { ci.src = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { ci.src = "ci-src" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { ci.default.src = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { optimizer = true, default = { optimizer = true, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default = { optimizer = true, src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("counts a refused default src toward duplication instead of taking the second definition", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-refused-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "../outside"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a multiline-string src value in the default profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-multiline-src-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = """contracts"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), "[profile.default]\nsrc = '''contracts'''\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = """contracts"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps a quoted profile name with trailing space distinct from default", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-profile-space-"));
    try {
      for (const [dir, count] of [["src", 1], ["contracts", 2], ["alternate", 3]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `C${i}.sol`), `contract C${i} {}\n`);
      }
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n[profile."default "]\nsrc = "alternate"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), "[profile.default]\nsrc = \"contracts\"\n[profile.'default ']\nsrc = \"alternate\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses trailing junk after the src value but keeps a trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-trailing-junk-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile.default.src = "contracts" trailing-junk\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.src = "contracts" # the contracts dir\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("a refused default src does not defer to a top-level bare src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-refused-bare-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "contracts"\nprofile.default.src = "../outside"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a default src containing a dot-dot segment instead of normalizing it, and pins the bare top-level fallback", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotdot-"));
    try {
      for (const dir of ["contracts", "src", "ci-src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile.default.src = "contracts/../contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'src = "contracts"\n[profile.ci]\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps base behaviour for a non-Foundry symlinked dir and refuses a backslash dot-dot src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-scope-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-scope-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "B.sol"), "contract B {}\n");
      fs.symlinkSync(outside, path.join(root, "Sources"), "dir");
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "profile.default.src = 'contracts\\..\\contracts'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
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
  it("refuses a src with an invalid TOML escape instead of decoding it loosely", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-bad-escape-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "\\u0063ontracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contrac\\qts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts\\ud800"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "contracts\\u0000evil"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads src past a doubly nested inline table and refuses trailing junk", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-nested-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Token.sol"), "contract Token {}\n");
      }
      fs.writeFileSync(path.join(root, "foundry.toml"), "profile = { default = { extra = { a = { b = 1 } }, src = \"contracts\" } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), "profile.default = { src = \"contracts\" } trailing-junk\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a duplicated bare top-level src and does not read an array-of-tables profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dupe-bare-"));
    try {
      for (const dir of ["contracts", "src", "ci-src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'src = "contracts"\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[[profile.default]]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses duplicate src in another profile and a dotted-vs-table default collision", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dupe-profile-"));
    try {
      for (const dir of ["contracts", "src", "ci-src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\nsrc = "contracts"\n[profile.ci]\nsrc = "ci-src"\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.ci.src = "ci-src"\nprofile.ci.src = "contracts"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default.src = "contracts"\n[profile.default]\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile.default]\nsrc = "contracts"\n[profile.ci]\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a symlinked src escaping the root and falls back on a dangling foundry.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-src-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-src-outside-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(outside, "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(outside, "C.sol"), "contract C {}\n");
      fs.symlinkSync(outside, path.join(root, "link"), "dir");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "link"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "foundry.toml"));
      fs.symlinkSync(path.join(root, "missing.toml"), path.join(root, "foundry.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("counts a refused bare src toward duplication and refuses inline-dotted trailing junk", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-refused-bare-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'src = "../evil"\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default.src = "contracts" junk }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile = { default.src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("foundry malformed header (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a malformed table header does not leave the parser at top level", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-malformed-header-"));
    try {
      for (const [dir, count] of [["ci-src", 2], ["src", 1], ["contracts", 3]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `Token${i}.sol`), "contract Token {}\n");
      }
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.ci] junk\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile.ci] junk\nsrc = "ci-src"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(toml, 'extra_output = [\n  ["abi"]\n]\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a duplicated table header instead of reading the second definition", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dup-header-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\n\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, '[profile.default]\nsrc = "contracts"\n[profile]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[[bin]]\nname = "a"\n[[bin]]\nname = "b"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a duplicate src key inside one inline table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dupinline-"));
    try {
      for (const dir of ["contracts", "other", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts", src = "other" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" }, default = { src = "other" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts", test = "other" }, ci = { src = "other" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "src", "A.sol"));
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts", src = "other" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a table header inside a multiline array", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-arrayheader-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\narr = [\n[profile.ci]\n]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile.default]\narr = [\n"[profile.ci]",\n]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile.ci]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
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

  it("reads a multiline basic-string src value spanning lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-src-multi-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = """\ncontracts\n"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = ' + "'''" + '\ncontracts\n' + "'''" + '\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.ci]\nsrc = """\ncontracts\n"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a quoted duplicate src in another profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dupe-quoted-"));
    try {
      for (const dir of ["contracts", "src", "ci-src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile."ci".src = "ci-src"\nprofile."ci".src = "contracts"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, "[profile]\n'ci'.src = \"ci-src\"\n'ci'.src = \"contracts\"\n[profile.default]\nsrc = \"contracts\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile."ci".src = "ci-src"\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keys the inline duplicate scan by dotted path, so default.src and ci.src coexist", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-path-"));
    try {
      for (const dir of ["contracts", "ci-src", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default.src = "contracts", ci.src = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { default.src = "contracts", default.src = "ci-src" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("decodes the TOML 1.1 hex escape in a dotted default src value and key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-hex-"));
    try {
      fs.mkdirSync(path.join(root, "contracts"), { recursive: true });
      fs.writeFileSync(path.join(root, "contracts", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "C.sol"), "contract C {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default.src = "contr\\x61cts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "foundry.toml"), 'profile.default."s\\x72c" = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses a profile header that extends an inline-table profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-inline-extend-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { default = { src = "contracts" } }\n[profile.ci]\nsrc = "ci-src"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { src = "contracts" }\n[profile.default]\nsrc = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads a multiline src value containing a lone quote of its own kind", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-multiline-quote-"));
    try {
      for (const dir of ["con'tracts", 'con"tracts', "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "con'tracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, 'con"tracts', "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, "[profile.default]\nsrc = \u0027\u0027\u0027con\u0027tracts\u0027\u0027\u0027\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, "[profile.default]\nsrc = \u0022\u0022\u0022con\\\u0022tracts\u0022\u0022\u0022\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not parse an oversized foundry.toml, falling back to src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-oversized-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const padding = "# " + "x".repeat(1048576) + "\n";
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile.default.src = "contracts"\n' + padding);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses extending a top-level inline default profile with a dotted key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-inline-extend-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile.default = {}\nprofile.default.src = "contracts"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(toml, 'profile.default = { src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("falls back when a dotted profile.default is redeclared as a table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-dupe-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"),
        'profile.default.src = "contracts"\n[profile.default]\noptimizer = true\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"),
        '[profile]\ndefault.src = "contracts"\n[profile.default]\noptimizer = true\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads src after a sibling inline table nested three levels deep", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-dotted-deep-"));
    try {
      for (const dir of ["contracts", "src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "A.sol"), "contract A {}\n");
      }
      fs.writeFileSync(path.join(root, "contracts", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, 'profile.default = { a = { b = { c = { d = 1 } } }, src = "contracts" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { default = { a = { b = { c = { d = 1 } } }, src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile = { x = { y = { z = { w = 1 } } }, default = { src = "contracts" } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, 'profile.default = { a = { b = { c = { src = "contracts" } } } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads a line-continued multiline basic-string src value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-src-continued-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "contracts/settlement"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "Fallback.sol"), "contract Fallback {}\n");
      fs.writeFileSync(path.join(root, "contracts/settlement", "A.sol"), "contract A {}\n");
      fs.writeFileSync(path.join(root, "contracts/settlement", "B.sol"), "contract B {}\n");
      const toml = path.join(root, "foundry.toml");
      fs.writeFileSync(toml, '[profile.default]\nsrc = "contracts/settlement"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile.default]\nsrc = """contracts/\\\n    settlement"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(toml, '[profile.default]\nsrc = """contracts\\\\\n    settlement"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not treat a quoted header segment containing an escaped NUL as profile.default", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-foundry-nul-header-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "Fallback.sol"), "contract Fallback {}\n");
      fs.writeFileSync(path.join(root, "evil", "Evil.sol"), "contract Evil {}\n");
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile\\u0000default"]\nsrc = "evil"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "foundry.toml"), '["profile\\x00default"]\nsrc = "evil"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
