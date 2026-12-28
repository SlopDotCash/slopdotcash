import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("buck2 cell discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Buck2 cells declared in .buckconfig", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/old", "libs/other", "libs/hash#dir", "libs/semi;dir", "libs/project"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n  two = libs/two\n  # old = libs/old\n\n[parser]\n  target_platform_detector_spec = target:root//...\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".buckconfig"), '[cells] ; declared cells\n  one = "libs/one"\n  hash = libs/hash#dir\n  semi = "libs/semi;dir"\n  two = libs/two # trailing comment\n[project]\n  proj = libs/project\n');
      expect(auditExternalServices(root).scannedFiles).toBe(4);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n  two = libs/two\n");
      fs.writeFileSync(path.join(root, "libs/other", "extra.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells] # local overrides\n  one = libs/other\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, ".buckconfig.local"));
      fs.rmSync(path.join(root, ".buckconfig"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads .buckconfig.d fragments, spaced paths, and glued section comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-frag-"));
    try {
      for (const dir of ["libs/one", "my cell/path", "libs/frag", "libs/other"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells];declared\n  one = libs/one\n  spaced = my cell/path\n  alias = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig.d", "10-extra"), "[cells]\n  frag = libs/frag\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  one = ${other}/one\n  alias = ${other}/one\n  spaced = libs/ot\\\nher\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  spaced =\n  frag = \"\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a root cell declared as '.' or './'", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck-root-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "top.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  root = .\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  root = ./\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, ".buckconfig"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a spaced cells header and a dotted cell name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-spaced-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[ cells ]\n  my.lib = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("orders fragments lexicographically and continues after an odd run of backslashes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-fragments-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2], ["a/b", 1]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig.d", "2-cells"), "[cells]\n  lib = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig.d", "10-cells"), "[cells]\n  lib = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, ".buckconfig.d"), { recursive: true, force: true });
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  lib = a\\\\\\\n    b\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("gives .buckconfig precedence over fragments and reads fragments in subdirectories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-precedence-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/frag", 2], ["libs/sub", 3]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d", "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  lib = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig.d", "10-x"), "[cells]\n  lib = libs/frag\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, ".buckconfig"));
      fs.writeFileSync(path.join(root, ".buckconfig.d", "sub", "10-x"), "[cells]\n  deep = libs/sub\n");
      expect(auditExternalServices(root).scannedFiles).toBe(5);
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  lib = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(4);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses symlinked .buckconfig.d fragments escaping the root, reads in-root symlinked fragments and any-name fragments in subdirectories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-frag-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-frag-outside-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(outside, "frag"), "[cells]\n  lib = libs/two\n");
      fs.symlinkSync(path.join(outside, "frag"), path.join(root, ".buckconfig.d", "10-x"));
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, ".buckconfig.d", "10-x"));
      fs.writeFileSync(path.join(root, "frag-inside"), "[cells]\n  lib = libs/two\n");
      fs.symlinkSync(path.join(root, "frag-inside"), path.join(root, ".buckconfig.d", "10-x"));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, ".buckconfig.d", "10-x"));
      fs.mkdirSync(path.join(root, "frag-dir"), { recursive: true });
      fs.writeFileSync(path.join(root, "frag-dir", "30-z"), "[cells]\n  lib = libs/two\n");
      fs.symlinkSync(path.join(root, "frag-dir"), path.join(root, ".buckconfig.d", "linked"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, ".buckconfig.d", "linked"));
      fs.mkdirSync(path.join(root, ".buckconfig.d", "sub"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig.d", "sub", "20-y"), "[cells]\n  lib = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not scan a cell symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(outside, "secret.py"), "VALUE = 1\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n  linked = libs/linked\n  escape = ../outside\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("merges a repeated [cells] section and bounds fragment recursion", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-repeat-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n[project]\n  x = y\n[cells]\n  two = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.symlinkSync(path.join(root, ".buckconfig.d"), path.join(root, ".buckconfig.d", "loop"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      let deep = path.join(root, ".buckconfig.d");
      for (let i = 0; i < 40; i++) { deep = path.join(deep, "d"); fs.mkdirSync(deep); }
      fs.writeFileSync(path.join(deep, "10-deep"), "[cells]\n  one = libs/two\n");
      fs.rmSync(path.join(root, ".buckconfig"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a legacy [repositories] cell when no [cells] section exists, and repositories-only keys survive beside [cells]", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-repos-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/one\n[cells]\n  two = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/two\n[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a cell declared through a config include, and bounds include cycles and escapes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-include-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "cells.inc"), "[cells]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:cells.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".buckconfig"), "<?file:cells.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "cells.inc"), "<file:cells.inc>\n[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:../outside.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, ".buckconfig"), "<?file:missing.inc>\n[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("joins a continuation backslash followed by trailing spaces after a continuation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-continuation-ws-"));
    try {
      fs.writeFileSync(path.join(root, "mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\nroot = \\  \n  .\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "cells.inc"), "[cells]\none = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:cells.\\  \n  inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("falls back to repositories when cells are empty and drops a cell a parameterised override cannot resolve", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-fallback-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig.d", "empty"), "[cells]\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".buckconfig"), '[cells]\n  one = "libs/one" # comment\n  two = libs/two\n');
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  one = ${CELL}/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a cell assignment after a full-line comment ending in a backslash, and bounds branching includes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-comment-continuation-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      for (const marker of ["#", ";"]) {
        fs.writeFileSync(path.join(root, ".buckconfig"), `[cells]\n  ${marker} old = libs/old\\\n  one = libs/one\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
      for (let i = 0; i < 24; i++) {
        fs.writeFileSync(path.join(root, `inc${i}.inc`), `<file:inc${i + 1}.inc>\n<file:inc${i + 1}.inc>\n`);
      }
      fs.writeFileSync(path.join(root, "inc24.inc"), "[cells]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:inc0.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not continue a line from inside an inline comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-inline-comment-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one # old path \\\n  two = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one ; old path \\\n  two = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("skips an oversized config instead of reading it whole, and an unresolvable override does not resurrect a repositories cell", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-oversized-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, ".buckconfig"), `#${"x".repeat(1100000)}\n[cells]\n  one = libs/one\n`);
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  two = libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, ".buckconfig.local"));
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[cells]\n  one = ${CELL}/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("drops a cell when a later repositories entry cannot resolve, like a cells entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-stale-repositories-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n[repositories]\n  one = ../outside\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n[repositories]\n  one = ${OTHER}/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, ".buckconfig"), "[repositories]\n  one = libs/one\n[cells]\n  one = ${OTHER}/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("skips a looping symlink in .buckconfig.d and still scans the declared cell", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-loop-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.symlinkSync("loop", path.join(root, ".buckconfig.d/loop"));
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("lets a later local repositories entry override a base cells entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-local-repositories-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.mkdirSync(path.join(root, "libs/other"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/other/mod.py"), "VALUE = 2\n");
      fs.writeFileSync(path.join(root, "libs/other/extra.py"), "VALUE = 3\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig.local"), "[repositories]\n  one = libs/other\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("still reads .buckconfig after a branching-include fragment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-diamond-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "libs/one/extra.py"), "VALUE = 2\n");
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig.d/10-diamond"), "<file:inc0.inc>\n");
      for (let i = 0; i < 14; i++) {
        fs.writeFileSync(path.join(root, ".buckconfig.d", `inc${i}.inc`), `<file:inc${i + 1}.inc>\n<file:inc${i + 1}.inc>\n`);
      }
      fs.writeFileSync(path.join(root, ".buckconfig.d/inc14.inc"), "# leaf\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers cells from a many-line included config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck-many-lines-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "cells.inc"),
        "#\n".repeat(200000) + "[cells]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:cells.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds cumulative expanded content across branching includes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-byte-budget-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, "cells.inc"), "[cells]\n  one = libs/one\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:cells.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      for (let i = 0; i < 6; i++) {
        fs.writeFileSync(path.join(root, `inc${i}.inc`), `<file:inc${i + 1}.inc>\n<file:inc${i + 1}.inc>\n`);
      }
      fs.writeFileSync(path.join(root, "inc6.inc"), "# leaf\n".repeat(120000));
      fs.writeFileSync(path.join(root, ".buckconfig"), "<file:inc0.inc>\n<file:cells.inc>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds expansion work cumulatively across fragments, reserving budget for .buckconfig", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-cumulative-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "VALUE = 1\n");
      }
      fs.mkdirSync(path.join(root, ".buckconfig.d"), { recursive: true });
      fs.writeFileSync(path.join(root, ".buckconfig.d/01-branch"), "<file:../inc0.inc>\n");
      fs.writeFileSync(path.join(root, ".buckconfig.d/99-cell"), "[cells]\n  two = libs/two\n");
      for (let i = 0; i < 13; i++) {
        fs.writeFileSync(path.join(root, `inc${i}.inc`), `<file:inc${i + 1}.inc>\n<file:inc${i + 1}.inc>\n`);
      }
      fs.writeFileSync(path.join(root, "inc13.inc"), "# leaf\n");
      fs.writeFileSync(path.join(root, ".buckconfig"), "[cells]\n  one = libs/one\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("scans a quote-heavy value line in linear time", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-quotes-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      fs.writeFileSync(path.join(root, ".buckconfig"),
        "[cells]\n  one = libs/one\n  bad = \"" + "\"".repeat(600000) + "\n  two = libs/one\n");
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds continuation-joining work on many continuation lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-buck2-continuations-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.py"), "VALUE = 1\n");
      const lines = ["[cells]", "  one = libs/one", "  bad = libs/a\\"];
      for (let i = 0; i < 120000; i++) lines.push("a\\");
      fs.writeFileSync(path.join(root, ".buckconfig"), lines.join("\n") + "\n");
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
