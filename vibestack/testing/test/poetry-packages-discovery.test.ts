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
  it("masks multiline strings around the poetry section and reads literal-string values", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-mask-"));
    try {
      for (const rel of ["libs/one", "libs/two", "ghost"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "mod.py"), "VALUE = 1\n");
      }
      const py = path.join(root, "pyproject.toml");
      const tq = '"'.repeat(3);
      fs.writeFileSync(py, 'description = ' + tq + '\n[tool.poetry]\npackages = [{include = "ghost"}]\n' + tq + '\n[tool.poetry]\ndescription = ' + tq + '\n[note]\n' + tq + '\npackages = [{include = "one", from = "libs"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, "[tool.poetry]\npackages = [{include = 'two', from = 'libs\\'}]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool.poetry]\npackages = [{include = "two", from = "libs"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("is not fooled by a triple quote inside a single-line string or escaped in a multiline string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-triple-"));
    try {
      for (const rel of ["libs/one", "ghost"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "mod.py"), "VALUE = 1\n");
      }
      const py = path.join(root, "pyproject.toml");
      const tq = '"'.repeat(3);
      fs.writeFileSync(py, "[project]\ndescription = 'a \"\"\" b'\n[tool.poetry]\npackages = [{include = \"one\", from = \"libs\"}]\n[tool.note]\ntext = " + tq + "\n" + tq + "\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[project]\ndescription = "a \'\'\' b"\n[tool.poetry]\npackages = [{include = "one", from = "libs"}]\n[tool.note]\ntext = \'\'\'\n\'\'\'\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a quoted packages key inside the poetry table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-quoted-key-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\n"packages" = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.poetry]\n'packages' = [{ include = 'pkgone', from = 'libs' }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads Poetry packages declared with dotted keys", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-dotted-"));
    try {
      for (const dir of ["a", "b", "c"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      const py = path.join(root, "pyproject.toml");
      fs.writeFileSync(py, '[tool]\npoetry.packages = [{ include = "a" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool.poetry.packages = [{ include = "b" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool]\npoetry = { packages = [{ include = "c" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool.other]\npoetry.packages = [{ include = "a" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool.poetry = { packages = [{ include = "a" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool = { poetry = { packages = [{ include = "b" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'other = { poetry = { packages = [{ include = "a" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool = { poetry = {\n  packages = [{ include = "c" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool]\npoetry = {\n  packages = [{ include = "a" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool = { poetry = { version = "1" } }\n[tool.other]\npackages = [{ include = "a" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, '[tool]\npoetry = { version = "1" }\npackages = [{ include = "a" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool = { poetry = { version = "1" } }\npackages = [{ include = "a" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, '[tool]\npoetry = { dependencies = { x = "1" }, packages = [{ include = "a" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads quoted include and from keys inside a package entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-quoted-entry-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ "include" = "pkgone", "from" = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.poetry]\npackages = [{ 'include' = 'pkgone', 'from' = 'libs' }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers inline Poetry packages regardless of dependency field order", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-inline-order-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "demo"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "demo", "__init__.py"), "");
      const py = path.join(root, "pyproject.toml");
      const dependencies = 'dependencies = { requests = { version = "^2.32", extras = ["socks"] } }';
      const packages = 'packages = [{ include = "demo", from = "libs" }]';
      fs.writeFileSync(py, `tool.poetry = { name = "demo", ${packages}, ${dependencies} }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, `tool.poetry = { name = "demo", ${dependencies}, ${packages} }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, `[tool]\npoetry = { ${dependencies}, ${packages} }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, `tool = { poetry = { ${dependencies}, ${packages} } }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, `tool.poetry = { description = "} packages = [{ include = \\"ghost\\" }]", ${dependencies}, ${packages} }\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool.poetry = { dependencies = { x = { packages = [{ include = "demo", from = "libs" }] } }, version = "1" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads quoted inline Poetry keys at the start of a field", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-quoted-inline-"));
    try {
      for (const dir of ["a", "b", "c"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      const py = path.join(root, "pyproject.toml");
      fs.writeFileSync(py, 'tool.poetry = { "packages" = [{ include = "a" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, "tool.poetry = { 'packages' = [{ include = 'b' }] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool = { "poetry" = { packages = [{ include = "c" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, "tool = { 'poetry' = { 'packages' = [{ include = 'a' }] } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool]\npoetry = { "packages" = [{ include = "b" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool.poetry = { description = \', "packages" = [{ include = "ghost" }]\', "packages" = [{ include = "c" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, 'tool.poetry = { dependencies = { x = { "packages" = [{ include = "a" }] } }, version = "1" }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not adopt another tool inline packages after a closed poetry inline table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-inline-decoy-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool]\npoetry = { version = "1" }\nother = { packages = [{ include = "pkgone", from = "libs" }] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a brace in an include string and a respelled from prefix", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-brace-from-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkg{old}"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkg{old}", "mod.py"), "x = 1\n");
      fs.mkdirSync(path.join(root, "libs", "demo"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "demo", "mod.py"), "x = 1\n");
      const py = path.join(root, "pyproject.toml");
      fs.writeFileSync(py, '[tool.poetry]\npackages = [{ include = "pkg{old}", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool.poetry]\npackages = [{ include = "demo", from = "./libs/" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, '[tool.poetry]\npackages = [{ include = "demo", from = "libs//" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes TOML basic-string escapes in include and from", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-escapes-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "pkg\\u006fne", from = "li\\u0062s" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a hatch or setuptools package symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-hatch-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-hatch-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "mod.py"), "x = 1\n");
      fs.symlinkSync(outside, path.join(root, "linked"), "dir");
      fs.mkdirSync(path.join(root, "realpkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "realpkg", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.hatch.build.targets.wheel]\npackages = ["linked"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.setuptools]\npackages = ["linked", "realpkg"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("reads Poetry packages declared as an array of tables", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-array-tables-"));
    try {
      for (const pkg of ["libs/one", "two"]) {
        fs.mkdirSync(path.join(root, pkg), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "__init__.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[[tool.poetry.packages]]\ninclude = \"one\"\nfrom = \"libs\"\n[[tool.poetry.packages]]\ninclude = \"two\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a pyproject.toml symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      const manifest = '[tool.poetry]\npackages = [{ include = "pkgone", from = "libs" }]\n';
      fs.writeFileSync(path.join(outside, "pyproject.toml"), manifest);
      fs.symlinkSync(path.join(outside, "pyproject.toml"), path.join(root, "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "pyproject.toml"));
      fs.writeFileSync(path.join(root, "pyproject-manifest.toml"), manifest);
      fs.symlinkSync(path.join(root, "pyproject-manifest.toml"), path.join(root, "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("decodes TOML escapes in an include path and refuses an invalid escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-escape-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{include = "libs\\u002fone"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{include = "libs\\qone"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not let an unterminated multiline string mask the poetry section", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-unterminated-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'description = """unterminated\n[tool.poetry]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'description = """ends with a quote""""\n[tool.poetry]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("skips a malformed poetry entry without aborting later packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-malformed-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "mod.py"), "VALUE = 2\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{include = "libs\\qone"}, {include = "libs/two"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers poetry packages under escaped key segments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-escaped-key-"));
    try {
      fs.mkdirSync(path.join(root, "pkgthree"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkgthree", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool."poet\\u0072y"]\npackages = [{ include = "pkgthree" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\n"pack\\u0061ges" = [{ "incl\\u0075de" = "pkgthree" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a poetry package whose from path steps up but stays inside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-dotdot-"));
    try {
      fs.mkdirSync(path.join(root, "shared"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "shared", from = "libs/.." }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "shared", from = "../outside" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("expands a glob include instead of treating it as a literal directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-glob-"));
    try {
      for (const dir of ["src/one", "src/two", "other/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "src/*" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "*", from = "src" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not adopt a packages decoy inside an inline-table comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-inline-comment-decoy-"));
    try {
      for (const dir of ["realpkg", "decoypkg"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "decoypkg", "extra.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool]\npoetry = { # packages = [{ include = \"decoypkg\" }]\n  name = \"x\", packages = [{ include = \"realpkg\" }] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores include and from decoys inside an earlier string value of a package entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-entry-decoy-"));
    try {
      for (const rel of ["real_pkg", "evil", "libs/real_pkg", "elsewhere/real_pkg"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "mod.py"), "value = 1\n");
      }
      const py = path.join(root, "pyproject.toml");
      fs.writeFileSync(py, "[tool.poetry]\npackages = [{ format = \" include = 'evil' \", include = \"real_pkg\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(py, "[tool.poetry]\npackages = [{ format = \" from = 'elsewhere' \", include = \"real_pkg\", from = \"libs\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("poetry inline field boundaries (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a spaced dotted key in an inline tool table is not a direct poetry field", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-boundary-"));
    try {
      fs.mkdirSync(path.join(root, "examples"), { recursive: true });
      fs.writeFileSync(path.join(root, "examples", "lesson.py"), "value = 1\n");
      const py = path.join(root, "pyproject.toml");
      fs.writeFileSync(py, 'tool = { formatter.poetry = { packages = [{ include = "examples" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool = { formatter . poetry = { packages = [{ include = "examples" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool = { poetry = { formatter . packages = [{ include = "examples" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(py, 'tool = { poetry = { packages = [{ include = "examples" }] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("poetry quoted header key (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("a following table whose quoted key contains a bracket ends the poetry section", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-quoted-header-"));
    try {
      for (const dir of ["real", "evil"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "evil", "extra.py"), "x = 1\n");
      const toml = path.join(root, "pyproject.toml");
      fs.writeFileSync(toml, '[tool.poetry]\nname = "demo"\n\n[tool."a]b"]\npackages = [{ include = "evil" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(toml, "[tool.poetry]\nname = \"demo\"\n\n[tool.'a]b']\npackages = [{ include = \"evil\" }]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(toml, '[tool.poetry]\npackages = [{ include = "real" }]\n\n[tool."a]b"]\npackages = [{ include = "evil" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("skips a symlink loop package beside a real one instead of crashing the audit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-loop-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "mod.py"), "x = 1\n");
      fs.symlinkSync(path.join(root, "loop"), path.join(root, "loop"));
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "loop" }, { include = "real", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("masks a multiline string after a hash inside a single-line string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-hash-mask-"));
    try {
      for (const dir of ["real", "ghost"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      const tq = '"'.repeat(3);
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[project]\ndescription = "a # b"\nlong = ' + tq + '\n[tool.poetry]\npackages = [{ include = "ghost" }]\n' + tq + '\n[tool.poetry]\npackages = [{ include = "real" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads include and from values spelled as multiline strings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-multiline-"));
    try {
      for (const dir of ["libs/pkgone", "libs/pkgtwo"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = """pkgone""", from = "libs" }, { include = "pkgtwo", from = ' + "'''libs'''" + ' }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "pkgone", from = """li' + "\\" + '\n  bs""" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("an external pyproject symlink does not suppress local packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-extmanifest-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-extmanifest-out-"));
    try {
      fs.mkdirSync(path.join(root, "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkgone", "__init__.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "ghost" }]\n');
      fs.symlinkSync(path.join(outside, "pyproject.toml"), path.join(root, "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads dotted packages after a nested array, a standalone module, and direct owner modules", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-nested-"));
    try {
      fs.mkdirSync(path.join(root, "namespace", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "namespace", "pkg", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'arr = [\n  [1],\n]\ntool.poetry.packages = [{ include = "namespace/pkg" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool]\nexample = [\n  [1, 2]\n]\npoetry.packages = [{ include = "namespace/pkg" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "libs"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "demo.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "demo.py", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
    const owner = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-owner-"));
    try {
      fs.mkdirSync(path.join(owner, "svc", "helpers"), { recursive: true });
      fs.writeFileSync(path.join(owner, "vibestack.json"), JSON.stringify({ spec: { owners: { svc: { dir: "svc", lang: "python" } } } }));
      fs.writeFileSync(path.join(owner, "svc", "main.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(owner, "svc", "helpers", "__init__.py"), "VALUE = 2\n");
      expect(auditExternalServices(owner).scannedFiles).toBe(2);
    } finally { fs.rmSync(owner, { recursive: true, force: true }); }
  });
  it("discovers single-file modules matched by a glob include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-globpy-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "pkg", "mod.py"), "VALUE = 2\n");
      fs.writeFileSync(path.join(root, "libs", "notes.txt"), "not python\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "libs/*.py" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.poetry]\npackages = [{ include = "libs/*" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized pyproject.toml for poetry packages", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkg", "mod.py"), "value = 1\n");
      const body = '[tool.poetry]\npackages = [{include = "pkg"}]\n';
      fs.writeFileSync(path.join(root, "pyproject.toml"), body);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a glob include with too many globstar segments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "pkg", "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkg", "sub", "mod.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\npackages = [{include = "**/**/**"}]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("still discovers hatch packages in an oversized pyproject.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-oversized-hatch-"));
    try {
      fs.mkdirSync(path.join(root, "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkg", "mod.py"), "value = 1\n");
      const body = '[tool.hatch.build.targets.wheel]\npackages = ["pkg"]\n';
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads packages after a nested-array element line in tool.poetry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-nested-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\nmatrix = [\n  [1, 2]\n]\npackages = [{ include = "pkgone", from = "libs" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not adopt hatch or setuptools packages past the pyproject size cap", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-oversized-pastcap-"));
    try {
      fs.mkdirSync(path.join(root, "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "pkg", "mod.py"), "value = 1\n");
      const pad = `#${"x".repeat(1048576)}\n`;
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${pad}[tool.hatch.build.targets.wheel]\npackages = ["pkg"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${pad}[tool.setuptools]\npackages = ["pkg"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), `[tool.hatch.build.targets.wheel]\npackages = ["pkg"]\n${pad}`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers Poetry packages in a CRLF pyproject.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-crlf-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[ tool.poetry ]\r\npackages = [{ include = "pkgone", from = "libs" }]\r\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\r\npackages = [{ include = "pkgone", from = "libs" }]\r\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds brace expansion work in a glob include instead of hanging", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-brace-work-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "aaaaaaaaaaaaa"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "aaaaaaaaaaaaa", "mod.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        `[tool.poetry]\npackages = [{ include = "libs/${"{a,b}".repeat(13)}" }]\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(5000);
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "mod.py"), "value = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\npackages = [{ include = "libs/{one,two}" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads a dotted packages key after a nested array at the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-nested-arr-"));
    try {
      fs.mkdirSync(path.join(root, "namespace", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "namespace", "pkg", "mod.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        'arr = [\n  [1]\n]\ntool.poetry.packages = [{ include = "namespace/pkg" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("decodes a Unicode escape in a single-line multiline basic from value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "poetry-discovery-esc-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "value = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\npackages = [{ include = "pkgone", from = """l\\u0069bs""" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[tool.poetry]\npackages = [{ include = "pkgone", from = """l\\qibs""" }]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not scan a symlinked __init__.py package outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-init-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-poetry-init-outside-"));
    try {
      fs.mkdirSync(path.join(root, "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "real", "__init__.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "__init__.py"), "VALUE = 2\n");
      fs.symlinkSync(outside, path.join(root, "linked"), "dir");
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\nname = \"x\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
