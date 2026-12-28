import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("uv workspace discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers uv workspace members and honours the exclude list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-ws-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.mkdirSync(path.join(root, "libs", "data"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "data", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = [".", "libs/*"]\nexclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["libs/*", "libs/one", "libs/o*"]\nexclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-outside-"));
      try {
        fs.writeFileSync(path.join(outside, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(outside, "pyproject.toml"), '[project]\nname = "evil"\n');
        fs.symlinkSync(outside, path.join(root, "libs", "evil"), "dir");
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      } finally {
        fs.rmSync(outside, { recursive: true, force: true });
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores an upper-case workspace table TOML would not recognise", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-case-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[TOOL.UV.WORKSPACE]\nmembers = ["libs/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a spaced and quoted workspace table header with a trailing comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-header-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      for (const header of ["[ tool.uv.workspace ] # workspace", '["tool".uv.workspace]', "[tool . uv . workspace]"]) {
        fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n' + header + '\nmembers = ["libs/*"]\nexclude = ["libs/skip"]\n');
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads quoted members and exclude keys under the uv workspace table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-quoted-keys-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\n"members" = ["libs/*"]\n\'exclude\' = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[TOOL.UV.WORKSPACE]\n"members" = ["libs/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads dotted workspace members and exclude under the uv table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-dotted-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\nworkspace.members = ["libs/*"]\nworkspace.exclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\n"workspace"."members" = ["libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\nworkspace = { members = ["libs/*"], exclude = ["libs/skip"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\nworkspace = { extra = { note = "x" }, members = ["./libs/one", "libs/one", "libs/two"], exclude = ["libs/skip"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\nworkspace = { members = ["libs/one]"], exclude = ["libs/skip"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads root-level and [tool] dotted uv workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-dotted-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'tool.uv.workspace.members = ["libs/*"]\ntool.uv.workspace.exclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool]\nuv.workspace.members = ["libs/*"]\nuv.workspace.exclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.other]\nuv.workspace.members = ["libs/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads inline workspace members at table depth one, not a nested table decoy", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-inline-nested-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "libs", "skip", "extra.py"), "VALUE = 2\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv]\nworkspace = { extra = { note = "x", members = ["libs/skip"] }, members = ["libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores members and exclude spelled inside an inline string value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-inline-string-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.uv]\nworkspace = { note = ', members = [\"libs/skip\"]', members = [\"libs/one\"] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.uv]\nworkspace = { note = ', exclude = [\"libs/one\"]', members = [\"libs/one\", \"libs/skip\"] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("skips an excluded uv project nested inside an included member", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-nested-exclude-"));
    try {
      for (const [dir, name] of [["libs/one", "one"], ["libs/one/archive", "archive"]]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "pyproject.toml"), `[project]\nname = "${name}"\nversion = "0.1.0"\n`);
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      const pyproject = path.join(root, "pyproject.toml");
      const writeRoot = (exclude: string): void => {
        fs.writeFileSync(pyproject, [
          "[project]", 'name = "root"', 'version = "0.1.0"',
          "[tool.uv.workspace]", 'members = ["libs/one", "libs/one/archive"]',
          `exclude = ["${exclude}"]`, "",
        ].join("\n"));
      };
      writeRoot("libs/one/archive");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      writeRoot("libs/*/archive");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      writeRoot("libs/other");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a fully inline tool table above the workspace level", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-fully-inline-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      const pyproject = path.join(root, "pyproject.toml");
      fs.writeFileSync(pyproject, '[tool]\nuv = { workspace = { members = ["libs/*"], exclude = ["libs/skip"] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(pyproject, 'tool = { uv = { workspace = { members = ["libs/*"], exclude = ["libs/skip"] } } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(pyproject, '[tool]\nuv = { extra = { workspace = { members = ["libs/skip"] } }, workspace = { members = ["libs/one"] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pyproject, '[tool.other]\nuv = { workspace = { members = ["libs/*"] } }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a hatch package that uv excludes, and ignores escaping or root excludes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-exclude-scope-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "mod.py"), "VALUE = 1\n");
      const pyproject = path.join(root, "pyproject.toml");
      const writeRoot = (exclude: string, extra = ""): void => {
        fs.writeFileSync(pyproject, [
          "[project]", 'name = "root"', 'version = "0.1.0"', extra,
          "[tool.uv.workspace]", 'members = ["libs/*"]',
          `exclude = ["${exclude}"]`, "",
        ].join("\n"));
      };
      writeRoot("libs/skip", '[tool.hatch.build.targets.wheel]\npackages = ["libs/skip"]');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      writeRoot("../libs/skip");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      writeRoot(".");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      writeRoot("libs/skip");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("unescapes member patterns and only unquotes keys inside the uv workspace table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-unescape-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      const pyproject = path.join(root, "pyproject.toml");
      fs.writeFileSync(pyproject, '[tool.uv.workspace]\nmembers = ["libs/\\u006fne"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pyproject, '[tool.uv.workspace]\nmembers = ["libs/*"]\n[tool.hatch.build.targets.wheel]\n"packages" = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours the exclude list through a symlink alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-exclude-alias-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.symlinkSync(path.join(root, "libs", "skip"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv.workspace]\nmembers = ["libs/*"]\nexclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads dotted-to-inline workspace tables at the root and under [tool]", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-dotted-inline-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'tool.uv.workspace = { members = ["libs/*"], exclude = ["libs/skip"] }\n\n[project]\nname = "root"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool]\nuv.workspace = { members = ["libs/*"], exclude = ["libs/skip"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });


  it("does not double-decode a literal-string or escaped-backslash member pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-literal-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      const pyproject = path.join(root, "pyproject.toml");
      fs.writeFileSync(pyproject, "[tool.uv.workspace]\nmembers = ['libs/\\u006fne']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pyproject, '[tool.uv.workspace]\nmembers = ["libs/\\\\u006fne"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pyproject, '[tool.uv.workspace]\nmembers = ["libs/\\u006fne"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("trims padded member patterns and survives an out-of-range unicode escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-pad-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nnote = "\\U00110000"\nmembers = [" libs/* "]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a pyproject.toml symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-manifest-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-manifest-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      const manifest = '[tool.uv.workspace]\nmembers = ["libs/*"]\n';
      fs.writeFileSync(path.join(outside, "pyproject.toml"), manifest);
      fs.symlinkSync(path.join(outside, "pyproject.toml"), path.join(root, "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "pyproject.toml"));
      fs.writeFileSync(path.join(root, "pyproject-real.toml"), manifest);
      fs.symlinkSync(path.join(root, "pyproject-real.toml"), path.join(root, "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers the same member from bare and quoted dotted keys with an escaped value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-quoted-dotted-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs/one/pyproject.toml"), "[project]\nname = \"one\"\nversion = \"0.1.0\"\n");
      const scan = (key: string) => {
        fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\nname = \"root\"\nversion = \"0.1.0\"\n[tool.uv]\n" + key + " = [\"libs/\\u006fne\"]\n");
        return auditExternalServices(root).scannedFiles;
      };
      expect({ bare: scan("workspace.members"), quoted: scan('workspace."members"') }).toEqual({ bare: 1, quoted: 1 });
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read a workspace table inside a multiline description", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-multiline-"));
    try {
      for (const member of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\ndescription = """\n[tool.uv]\nworkspace = { members = ["libs/skip"] }\n"""\n\n[tool.uv.workspace]\nmembers = ["libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps Hatch and setuptools triple-quoted package values readable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-hatch-triple-"));
    try {
      fs.mkdirSync(path.join(root, "libpkg"), { recursive: true });
      fs.writeFileSync(path.join(root, "libpkg", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.hatch.build.targets.wheel]\npackages = ["""libpkg"""]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), "[tool.setuptools.packages.find]\nwhere = ['''libpkg''']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses an absolute member pattern instead of reading it relative to the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-abs-member-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["/libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["C:/libs/one", "../libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans a member declared with a multiline basic string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-multiline-member-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/pyproject.toml"), '[project]\nname = "one"\nversion = "1.0"\n');
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv.workspace]\nmembers = [' + '"""libs/one"""' + ']\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv.workspace]\nmembers = [' + "'".repeat(3) + 'libs/one' + "'".repeat(3) + ']\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps auditing an excluded uv member that Hatch ships inside its package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-hatch-nested-"));
    try {
      fs.mkdirSync(path.join(root, "libpkg/plugins"), { recursive: true });
      fs.writeFileSync(path.join(root, "libpkg/main.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libpkg/plugins/mod.py"), "VALUE = 2\n");
      fs.writeFileSync(path.join(root, "libpkg/plugins/pyproject.toml"), '[project]\nname = "plugins"\nversion = "1.0"\n');
      fs.writeFileSync(path.join(root, "pyproject.toml"), [
        '[project]', 'name = "example"', 'version = "1.0"',
        '[tool.hatch.build.targets.wheel]', 'packages = ["libpkg"]',
        '[tool.uv.workspace]', 'members = ["libpkg/*"]', 'exclude = ["libpkg/plugins"]',
      ].join("\n"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("uv multi-line inline workspace table (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("reads members and exclude from an inline table spanning lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-multiline-inline-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "' + member + '"\n');
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv]\nworkspace = {\n  members = ["libs/*"],\n  exclude = ["libs/skip"],\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv]\nworkspace = { members = ["libs/one"],\n  exclude = ["libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("uv multiline string exclusion (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("treats a multiline uv exclusion like its single-line equivalent", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "uv-multiline-exclude-"));
    try {
      for (const name of ["one", "skip"]) {
        const pkg = path.join(root, "libs", name);
        fs.mkdirSync(pkg, { recursive: true });
        fs.writeFileSync(path.join(pkg, "pyproject.toml"), `[project]\nname = "${name}"\nversion = "1.0.0"\n`);
        fs.writeFileSync(path.join(pkg, "mod.py"), "VALUE = 1\n");
      }
      const audit = (exclude: string) => {
        fs.writeFileSync(path.join(root, "pyproject.toml"), [
          '[project]', 'name = "root"', 'version = "1.0.0"',
          '[tool.uv.workspace]', 'members = ["libs/*"]', `exclude = [${exclude}]`,
        ].join("\n"));
        return auditExternalServices(root).scannedFiles;
      };
      expect({ singleLine: audit('"libs/skip"'), multiline: audit('"""\nlibs/skip"""') })
        .toEqual({ singleLine: 1, multiline: 1 });
      expect(audit("'''\nlibs/skip\n'''")).toBe(1);
      expect(audit('"""libs/skip\n"""')).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a triple-quoted member and exclude with an apostrophe", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-triple-apostrophe-"));
    try {
      for (const member of ["it's", "don't", "one"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), '[project]\nname = "x"\n');
      }
      const tq = '"'.repeat(3);
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = [' + tq + "libs/it's" + tq + ", " + tq + "libs/don't" + tq + ', "libs/one"]\nexclude = [' + tq + "libs/don't" + tq + "]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads escaped quoted keys in the workspace header and members key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-escaped-key-"));
    try {
      for (const member of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "pyproject.toml"), "[project]\nname = \"x\"\n");
        fs.writeFileSync(path.join(root, "libs", member, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\n\n["t\\u006fol".uv.workspace]\n"memb\\u0065rs" = ["libs/*"]\nexclude = ["libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a member whose pyproject.toml symlinks outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-member-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-member-outside-"));
    try {
      for (const member of ["one", "foo"]) {
        fs.mkdirSync(path.join(root, "libs", member), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", member, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(outside, "pyproject.toml"), '[project]\nname = "foo"\n');
      fs.symlinkSync(path.join(outside, "pyproject.toml"), path.join(root, "libs", "foo", "pyproject.toml"));
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv.workspace]\nmembers = ["libs/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "foo", "pyproject.toml"));
      fs.writeFileSync(path.join(root, "libs", "foo", "pyproject-real.toml"), '[project]\nname = "foo"\n');
      fs.symlinkSync(path.join(root, "libs", "foo", "pyproject-real.toml"), path.join(root, "libs", "foo", "pyproject.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads an escaped inline members key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-escaped-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.uv]\nworkspace = { "memb\\u0065rs" = ["libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized pyproject.toml for uv workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      const body = '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["libs/*"]\n';
      fs.writeFileSync(path.join(root, "pyproject.toml"), body);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("still discovers Hatch packages from an oversized pyproject.toml while skipping uv members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-oversized-hatch-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.mkdirSync(path.join(root, "hatched"), { recursive: true });
      fs.writeFileSync(path.join(root, "hatched", "mod.py"), "VALUE = 2\n");
      const body = '[project]\nname = "root"\n\n[tool.uv.workspace]\nmembers = ["libs/*"]\n\n[tool.hatch.build.targets.wheel]\npackages = ["hatched"]\n';
      fs.writeFileSync(path.join(root, "pyproject.toml"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not discover a Hatch table spelled inside a multiline string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-hatch-decoy-"));
    try {
      fs.mkdirSync(path.join(root, "decoy"), { recursive: true });
      fs.writeFileSync(path.join(root, "decoy", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[project]\nname = "root"\ndescription = """\n[tool.hatch.build.targets.wheel]\npackages = ["decoy"]\n"""\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not read past the 1 MiB cap for a Hatch table in an oversized pyproject.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-oversized-late-hatch-"));
    try {
      fs.mkdirSync(path.join(root, "hatched"), { recursive: true });
      fs.writeFileSync(path.join(root, "hatched", "mod.py"), "VALUE = 1\n");
      const body = `[project]\nname = "root"\n#${"x".repeat(1048576)}\n[tool.hatch.build.targets.wheel]\npackages = ["hatched"]\n`;
      fs.writeFileSync(path.join(root, "pyproject.toml"), body);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("dedupes a member reached through a symlink alias and keeps Hatch packages inside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-uv-alias-dedupe-"));
    const outside = `${root}-outside`;
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "pyproject.toml"), '[project]\nname = "one"\n');
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.symlinkSync(path.join(root, "libs", "one"), path.join(root, "alias"), "dir");
      fs.mkdirSync(outside, { recursive: true });
      fs.writeFileSync(path.join(outside, "evil.py"), "VALUE = 2\n");
      fs.symlinkSync(outside, path.join(root, "evil"), "dir");
      fs.writeFileSync(path.join(root, "pyproject.toml"),
        `[tool.uv.workspace]\nmembers = ["libs/one", "alias"]\n[tool.hatch.build.targets.wheel]\npackages = ["evil", "../${path.basename(outside)}"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
