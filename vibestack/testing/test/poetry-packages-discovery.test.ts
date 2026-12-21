import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("poetry packages discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers tool.poetry packages with and without a from directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-"));
    try {
      for (const dir of ["libs/pkgone", "libs/pkgtwo", "pkgthree"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\nname = "x"\npackages = [\n  { include = "pkgone", from = "libs" },\n  { from = "libs", include = "pkgtwo" },\n  { include = "pkgthree" },\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\nname = "x"\n\n[tool.other]\npackages = [{ include = "pkgthree" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry] # main package\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry ]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[TOOL.POETRY]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.Poetry]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\n# packages = [{ include = "pkgthree" }, { include = "pkgtwo", from = "libs" }]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [\n  { include = "pkgone", from = "libs" }, # ] not the end\n  { include = "pkgthree" },\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[ tool.poetry ]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '["tool"."poetry"]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "['tool'.poetry]\npackages = [{ include = \"pkgone\", from = \"libs\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[ \"tool\" . 'poetry' ] # main package\npackages = [{ include = \"pkgone\", from = \"libs\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '["TOOL"."POETRY"]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry.dependencies]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry.dependencies]\npackages = [{ include = "pkgthree" }]\n[ tool.poetry ]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses Poetry include/from values that escape the project root", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-escape-"));
    const root = path.join(base, "repo");
    try {
      fs.mkdirSync(path.join(base, "libs", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(base, "libs", "pkg", "mod.py"), "x = 1\n");
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.poetry]\npackages = [{ include = \"pkg\", from = \"../libs\" }, { include = \"../libs/pkg\" }, { include = \"/etc\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("ignores a commented-out entry on the same line as a live entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-comment-"));
    try {
      for (const dir of ["real", "old", "libs/real"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [\n  { include = "real" }, # { include = "old" }\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "real" # , from = "libs"\n}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "real"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a Poetry package symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-outside-"));
    try {
      fs.mkdirSync(path.join(root, "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "real", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(outside, "mod.py"), "x = 1\n");
      fs.symlinkSync(outside, path.join(root, "linked"), "dir");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "real" }, { include = "linked" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("multiline strings are no decoy header and do not cut the section; literal backslashes and matched quotes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-multiline-"));
    try {
      for (const dir of ["real", "old", "rea'l", 'rea"l', "real\\"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\ndescription = """\n[tool.poetry]\npackages = [{ include = "old" }]\n"""\n[tool.poetry]\ndescription = """\n[note]\n"""\npackages = [{ include = "real" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\ndescription = '''\n[tool.poetry]\npackages = [{ include = \"old\" }]\n'''\n[tool.poetry]\ndescription = '''\n[note]\n'''\npackages = [{ include = \"real\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.poetry]\npackages = [{ include = 'real\\' }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "rea\'l" }, { include = \'rea"l\' }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.poetry]\npackages = [{ include = \"old' }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
