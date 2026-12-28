import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("bazel local repository discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers local_repository paths declared in WORKSPACE and MODULE.bazel", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-local-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/old", "libs/three", "libs/four"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'workspace(name = "x")\nlocal_repository(name = "one", path = "libs/one")\n# local_repository(name = "old", path = "libs/old")\nnew_local_repository(\n    name = "two",\n    path = "libs/two",\n    build_file_content = "exports_files([])",\n)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'module(name = "x")\nlocal_repository(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "MODULE.bazel"));
      fs.writeFileSync(path.join(root, "WORKSPACE"), "local_repository(name = 'three', path = 'libs/three', build_file_content = \"\"\"\n# not a comment\nlocal_repository(name = \"old\", path = \"libs/old\")\n\"\"\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_repo = use_repo_rule("@bazel_tools//tools/build_defs/repo:local.bzl", "local_repository")\nlocal_repo(name = "four", path = "libs/four")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {

      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not take a path spelled inside another argument string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-stringpath-"));
    try {
      for (const dir of ["libs/old", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), "new_local_repository(name = \"two\", build_file_content = \"path = 'libs/old'\", path = \"libs/two\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "two"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a local repository symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "mod.py"), "VALUE = 1\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "one", path = "libs/one")\nlocal_repository(name = "linked", path = "libs/linked")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a root local repository declared with path dot", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-root-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "root", path = ".")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'new_local_repository(name = "root", path = "./")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a local repository declared with a Starlark raw-string path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-raw-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "one", path = r"libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), "local_repository(name = 'one', path = r'libs/one')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a literal-concatenated path and never truncates a variable suffix", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-concat-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "one", path = "libs" + "/one")\nlocal_repository(name = "two", path = "libs" + suffix)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a path built from a plain string variable assigned earlier in the file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-var-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'LIBS = "libs"\nlocal_repository(name = "one", path = LIBS + "/one")\nlocal_repository(name = "two", path = OTHER + "/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'SUFFIX = "/two"\nlocal_repository(name = "two", path = "libs" + SUFFIX)\nlocal_repository(name = "late", path = LATE + "/one")\nLATE = "libs"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'P = "libs/one"\nP = compute()\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'P = "libs/one"\nP = UNKNOWN + "/two"\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'LIBS = "libs"\nLIBS = compute()\nlocal_repository(name = "one", path = LIBS + "/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'P = "libs/one";\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'P = "libs/one" + ";two";\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a local_path_override module in MODULE.bazel", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-override-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'module(name = "x")\nlocal_path_override(module_name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a local_repository call spelled inside a single-line string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-string-"));
    try {
      for (const dir of ["libs/one", "libs/old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "one", path = "libs/one", build_file_content = "local_repository(name = \'old\', path = \'libs/old\')")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("prefers WORKSPACE.bazel over a stale WORKSPACE, decodes escapes, and scopes aliases", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-precedence-"));
    try {
      for (const dir of ["libs/one", "libs/old", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "one", path = "libs/\\u006fne")\n');
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "old", path = "libs/old")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE.bazel"));
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repo = use_repo_rule(("@x//:defs.bzl",), "local_repository")\nlocal_repo(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repo(name = "two", path = "libs/two")\nlocal_repo = use_repo_rule("@x//:defs.bzl", "local_repository")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repo = use_repo_rule("@x//:defs.bzl", "local_repository")\nlocal_repo = something_else\nlocal_repo(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'repo_name = use_repo_rule("@x//:defs.bzl", "local_repository")\nbazel_dep(name = "platforms", version = "0.0.11", repo_name = "my_platforms")\nrepo_name(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'repo_name = use_repo_rule("@x//:defs.bzl", "local_repository")\nrepo_name = something_else\nrepo_name(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("decodes an octal escape and MODULE.bazel wins a same-name repository", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-octal-"));
    try {
      for (const pkg of ["one", "stale"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), String.raw`local_repository(name = "one", path = "libs/stale")` + "\n");
      fs.writeFileSync(path.join(root, "MODULE.bazel"), String.raw`P = "libs/\157ne"` + "\n" + String.raw`local_path_override(module_name = "x", path = P)` + "\n" + String.raw`local_repository(name = "one", path = "libs/\157ne")` + "\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("module_name override suppresses a same-name WORKSPACE repo even with a name decoy in build_file_content", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-module-name-"));
    try {
      for (const pkg of ["one", "stale"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'new_local_repository(build_file_content = "name = \'decoy\'", name = "one", path = "libs/stale")\n');
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits local declarations uniformly in WORKSPACE and MODULE.bazel", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-uniform-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "lib.rs"), "pub fn a() {}\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_path_override(module_name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_repository(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("takes the top-level path over a nested call path and keeps non-Bazel symlinked dirs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-nested-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-generic-outside-"));
    try {
      for (const dir of ["libs/old", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'new_local_repository(name = "two", build_file = gen(path = "libs/old"), path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "two"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "WORKSPACE.bazel"));
      fs.writeFileSync(path.join(outside, "index.ts"), "export {};\n");
      fs.mkdirSync(path.join(root, "packages", "linked"), { recursive: true });
      fs.symlinkSync(outside, path.join(root, "packages", "linked", "src"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("decodes an eight-digit unicode escape in a local repository path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-longunicode-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "two", path = "libs/\\U00000074wo")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a WORKSPACE or MODULE.bazel symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "WORKSPACE"), 'local_repository(name = "one", path = "libs/one")\n');
      fs.symlinkSync(path.join(outside, "WORKSPACE"), path.join(root, "WORKSPACE"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "workspace-config.txt"), 'local_repository(name = "one", path = "libs/one")\n');
      fs.symlinkSync(path.join(root, "workspace-config.txt"), path.join(root, "WORKSPACE"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.rmSync(path.join(root, "workspace-config.txt"));
      fs.writeFileSync(path.join(outside, "MODULE.bazel"), 'local_repository(name = "one", path = "libs/one")\n');
      fs.symlinkSync(path.join(outside, "MODULE.bazel"), path.join(root, "MODULE.bazel"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("resolves an augmented assignment to a repository path variable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-augassign-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = "libs"\nP += "/one"\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = "libs"\nP += UNKNOWN\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a positional repository path argument", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-positional-"));
    try {
      for (const dir of ["third_party/vendored", "third_party/mod"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'new_local_repository("vendored", "third_party/vendored", build_file = "vendored.BUILD")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override("mod", "third_party/mod")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'new_local_repository("one", "third_party/vendored", build_file = "vendored.BUILD")\n');
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "one", path = "third_party/mod")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'new_local_repository(name = "one", path = "third_party/vendored", build_file = "vendored.BUILD")\n');
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override("one", "third_party/mod")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a triple-quoted path and name, never a decoy call inside one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-triple-"));
    try {
      for (const dir of ["libs/foo", "libs/bar", "libs/ghost"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.kt"), "class Main\n");
      }
      const tq = '"'.repeat(3);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "local_repository(name = " + tq + "foo" + tq + ", path = " + tq + "libs/foo" + tq + ")\n" +
        "local_repository(name = 'bar', path = " + "'".repeat(3) + "libs/bar" + "'".repeat(3) + ")\n" +
        "note = " + tq + 'local_repository(name = "ghost", path = "libs/ghost")' + tq + "\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a path variable assigned inside an if block", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-ifvar-"));
    try {
      for (const dir of ["libs/foo", "libs/bar"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'if True:\n    p = "libs/foo"\nlocal_repository(name = "foo", path = p)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"),
        'if True:\n    p = "libs/bar"\nlocal_repository(name = "bar", path = p)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a MODULE.bazel override outside the root still suppresses the same-name WORKSPACE entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-override-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "one", path = "libs/one")\n');
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "one", path = "../one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "one", path = SOMEWHERE)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "two", path = "../two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers a repository rule renamed by a load alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-load-alias-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'load("@bazel_tools//tools/build_defs/repo:local.bzl", my_local = "local_repository")\nmy_local(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'load("@bazel_tools//tools/build_defs/repo:local.bzl", my_local = "http_archive")\nmy_local(name = "two", path = "libs/two")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers parenthesised local repository paths and variables", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-paren-path-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'P = ("libs/three")\nlocal_repository(name = "one", path = ("libs/one"))\nlocal_repository(name = "two", path = ("libs/" + "two"))\nlocal_repository(name = "three", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a keyword module_name variable so the MODULE override suppresses the WORKSPACE entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-kwname-var-"));
    try {
      for (const dir of ["libs/one", "vendor/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'NAME = "one"\nlocal_path_override(module_name = NAME, path = "libs/one")\n');
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "one", path = "vendor/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not let a keyword argument overwrite a tracked path variable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-kwarg-"));
    try {
      for (const dir of ["libs/one", "libs/stale"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "libs/one/extra.py"), "VALUE = 2\n");
      const workspace = path.join(root, "WORKSPACE");
      fs.writeFileSync(workspace, 'P = "libs/one"\nsome_rule(\n    name = "x",\n    P = "libs/stale"\n)\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(workspace, 'P = "libs/one"\nsome_rule(\n    name = "x",\n    P = "libs/stale",\n)\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a parenthesised multi-line path variable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-multiline-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = (\n    "libs/one"\n)\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = (\n    "libs/" +\n    "one"\n)\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a local repository with a doubly parenthesised path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-double-paren-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/One.kt"), "fun one() {}\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'local_repository(name = "one", path = (("libs/one")))\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a path variable assigned a triple-quoted or parenthesized string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-triple-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = \x22\x22\x22libs/one\x22\x22\x22\nlocal_repository(name = "one", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "libs", "one", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "two", "client.ts"), "export const y = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'P = "libs" + ("/two")\nlocal_repository(name = "two", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not discover a repository declared inside an if False block", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-dead-"));
    try {
      fs.mkdirSync(path.join(root, "libs/ghost"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/ghost/client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/client.ts"), "export const y = 1;\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'if False:\n    P = "libs/ghost"\n    local_repository(name = "ghost", path = "libs/ghost")\nlocal_repository(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'if False:\n    P = "libs/ghost"\nlocal_repository(name = "ghost", path = P)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps a load alias whose only reassignment sits in a dead block", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-dead-alias-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'load("@bazel_tools//tools/build_defs/repo:local.bzl", my_local = "local_repository")\nif False:\n    my_local = something\nmy_local(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'load("@bazel_tools//tools/build_defs/repo:local.bzl", my_local = "local_repository")\nmy_local = something\nmy_local(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not parse an oversized WORKSPACE for local repositories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "x = 1\n");
      const body = 'local_repository(name = "one", path = "libs/one")\n';
      fs.writeFileSync(path.join(root, "WORKSPACE"), body);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"), `${body}#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not discover through a directly rebound local_repository name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-rebound-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'local_repository(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'local_repository = something\nlocal_repository(name = "one", path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers promptly after thousands of assignments before one call", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-many-assign-"));
    try {
      fs.mkdirSync(path.join(root, "vendor/a"), { recursive: true });
      fs.writeFileSync(path.join(root, "vendor/a/client.ts"), "export const x = 1;\n");
      const assigns = Array.from({ length: 6000 }, (_v, i) => `v${i} = "x"`).join("\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        `${assigns}\nlocal_repository(name = "a", path = "vendor/a")\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a local_repository in the else branch of if True is not discovered", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-if-true-else-"));
    try {
      for (const dir of ["vendor/x", "vendor/y"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "if True:\n    pass\nelse:\n    local_repository(name = \"x\", path = \"vendor/x\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "if False:\n    local_repository(name = \"x\", path = \"vendor/x\")\nelse:\n    local_repository(name = \"y\", path = \"vendor/y\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not scan the else arm of an if False / elif True chain", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-elif-true-"));
    try {
      for (const dir of ["libs/a", "libs/b", "libs/c"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "if False:\n    local_repository(name = \"a\", path = \"libs/a\")\nelif True:\n    local_repository(name = \"b\", path = \"libs/b\")\nelse:\n    local_repository(name = \"c\", path = \"libs/c\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps the else arm dead after an if True / elif chain and a nested if True", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-elif-chain-"));
    try {
      for (const dir of ["libs/a", "libs/b", "libs/c", "libs/d"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "if True:\n    local_repository(name = \"a\", path = \"libs/a\")\nelif False:\n    local_repository(name = \"b\", path = \"libs/b\")\nelse:\n    local_repository(name = \"c\", path = \"libs/c\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        "if True:\n    if True:\n        local_repository(name = \"a\", path = \"libs/a\")\n    else:\n        local_repository(name = \"b\", path = \"libs/b\")\nelse:\n    local_repository(name = \"c\", path = \"libs/c\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not let a conditional reassignment win over a top-level path variable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-condvar-"));
    try {
      for (const dir of ["vendor/a", "vendor/b"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'p = "vendor/a"\nif some_flag:\n    p = "vendor/b"\nlocal_repository(name = "x", path = p)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'p = "vendor/a"\nfor _ in []:\n    p = "vendor/b"\nlocal_repository(name = "x", path = p)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "WORKSPACE"),
        'if True:\n    p = "vendor/a"\nlocal_repository(name = "x", path = p)\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("suppresses the same WORKSPACE repository when MODULE uses a concatenated name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-concat-name-"));
    try {
      for (const dir of ["libs/one", "vendor/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "WORKSPACE"), 'local_repository(name = "one", path = "vendor/one")\n');
      const writeModule = (name: string) => fs.writeFileSync(path.join(root, "MODULE.bazel"),
        'module(name = "root")\nbazel_dep(name = "one", version = "1.0")\n' +
        'local_path_override(module_name = ' + name + ', path = "libs/one")\n');
      writeModule('"one"');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      writeModule('"o" + "ne"');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "MODULE.bazel"),
        'suffix = "ne"\nmodule(name = "root")\nlocal_path_override(module_name = ("o" + suffix), path = "libs/one")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("joins a non-raw path literal split by a backslash line continuation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-continuation-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), 'local_repository(name = "one", path = "libs/\\\none")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE.bazel"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), 'local_path_override(module_name = "one", path = "libs/\\\none")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("joins a variable path literal split by a backslash line continuation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-var-continuation-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      for (const workspace of [
        'P = "libs/\\\none"\nlocal_repository(name = "one", path = P)\n',
        'P = ("libs/\\\none")\nlocal_repository(name = "one", path = P)\n',
        'P = "libs/\\\r\none"\r\nlocal_repository(name = "one", path = P)\r\n',
      ]) {
        fs.writeFileSync(path.join(root, "WORKSPACE.bazel"), workspace);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers the repository after a multiline string with an escaped triple quote", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-escaped-triple-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "x = 1\n");
      for (const [file, declaration] of [
        ["WORKSPACE", 'local_repository(name = "one", path = "libs/one")'],
        ["MODULE.bazel", 'local_path_override(module_name = "one", path = "libs/one")'],
      ] as const) {
        const config = path.join(root, file);
        fs.writeFileSync(config, ['NOTE = """an ordinary note', '"""', declaration, ""].join("\n"));
        expect(auditExternalServices(root).scannedFiles, "ordinary multiline string").toBe(1);
        fs.writeFileSync(config, [String.raw`NOTE = """a note with an escaped \"\"\" delimiter`, '"""', declaration, ""].join("\n"));
        expect(auditExternalServices(root).scannedFiles, "escaped triple quote").toBe(1);
        fs.rmSync(config);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a path built by semicolon-separated assignments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-semicolon-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/source.py"), "VALUE = 1\n");
      for (const [file, declaration] of [
        ["WORKSPACE.bazel", 'local_repository(name = "one", path = Q)'],
        ["MODULE.bazel", 'local_path_override(module_name = "one", path = Q)'],
      ] as const) {
        const config = path.join(root, file);
        fs.writeFileSync(config, ['P = "libs/"', 'Q = P + "one"', declaration].join("\n") + "\n");
        expect(auditExternalServices(root).scannedFiles, "separate lines").toBe(1);
        fs.writeFileSync(config, ['P = "libs/"; Q = P + "one"', declaration].join("\n") + "\n");
        expect(auditExternalServices(root).scannedFiles, "same line").toBe(1);
        fs.rmSync(config);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers an absolute local repository path inside the root and rejects one outside it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-absolute-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bazel-absolute-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "WORKSPACE"), `local_repository(name = "one", path = ${JSON.stringify(path.join(root, "libs/one"))})\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "WORKSPACE"));
      fs.writeFileSync(path.join(root, "MODULE.bazel"), `local_path_override(module_name = "one", path = ${JSON.stringify(path.join(root, "libs", "..", "libs/one"))})\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "MODULE.bazel"), `local_path_override(module_name = "one", path = ${JSON.stringify(outside)})\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
