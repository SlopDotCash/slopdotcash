import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("pants source roots discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Pants source roots from root_patterns in pants.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), "[GLOBAL]\npants_version = \"2.20.0\"\n\n[source]\nroot_patterns = [\n  \"/libs/one\",\n  \"/libs/two\",\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[ source ]\nroot_patterns = [\"/libs/one\", \"/libs/two\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/libs/*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[SOURCE]\nroot_patterns = [\"/libs/one\", \"/libs/two\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"//libs/one\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "pants.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands root and mid-pattern globs, honours negations, and reads a quoted source table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-glob-"));
    try {
      for (const dir of ["alpha", "beta"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), "[source] # roots\nroot_patterns = [\"/*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      for (const dir of ["crates/one/python", "crates/two/python", "crates/legacy/python"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), "[\"source\"]\nroot_patterns = [\"/crates/*/python\", \"-crates/legacy/python\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/crates/**/python\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source.sub]\nroot_patterns = [\"/alpha\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/crates/py*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a negation nested under a broader include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-nested-neg-"));
    try {
      for (const dir of ["libs/one", "libs/legacy"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "libs", "top.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/libs\", \"-libs/legacy\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours an exact re-inclusion after a negation and a symlinked root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-reinclude-"));
    try {
      for (const dir of ["libs/keep", "libs/legacy", "real/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-libs/legacy", "/libs/legacy"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-libs/legacy"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"));
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/linked/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a later include under a broader negation wins for its subtree only", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-broad-neg-"));
    try {
      for (const dir of ["libs/a", "libs/b", "libs/group/c", "libs/group/d"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-libs", "/libs/a"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["-libs", "/libs/group/c"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/a", "-libs"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a literal symlink segment that resolves outside the root", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-literal-link-"));
    const root = path.join(base, "root");
    try {
      fs.mkdirSync(path.join(base, "outside", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(base, "outside", "pkg", "client.py"), "x = 1\n");
      fs.mkdirSync(path.join(root, "libs", "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "client.py"), "x = 1\n");
      fs.symlinkSync(path.join(base, "outside"), path.join(root, "linked"), "dir");
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/linked/*", "/libs/real"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/linked", "/libs/real"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/linked/**", "/libs/real"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("a later ancestor include re-includes an earlier excluded subtree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-ancestor-reinclude-"));
    try {
      for (const dir of ["libs/one", "libs/legacy"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["-libs/legacy", "/libs"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-libs/legacy"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["-libs/legacy", "/libs", "-libs/legacy"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads dotted and quoted root_patterns spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-spell-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), 'source.root_patterns = ["/libs/one", "/libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\n"root_patterns" = ["/libs/one", "/libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\n'root_patterns' = [\"/libs/one\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("maps the root root_pattern to the repository root and keeps negations", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-root-"));
    try {
      fs.writeFileSync(path.join(root, "client.py"), "x = 1\n");
      for (const mod of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/", "-/libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["."]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a dotted source key inside an unrelated table as top-level source", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-dotted-table-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[GLOBAL]\nsource.root_patterns = ["/libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), 'source.root_patterns = ["/libs/one"]\n[GLOBAL]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[GLOBAL]\nsource.root_patterns = ["/libs/one"]\n[source]\nroot_patterns = ["/libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads the inline-table source spelling, only at the top level", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-inline-"));
    try {
      for (const [dir, count] of [["libs/one", 1], ["libs/two", 2]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.py`), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), 'source = { root_patterns = ["/libs/one", "/libs/two"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), '[GLOBAL]\nsource = { root_patterns = ["/libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), '"source" = { "root_patterns" = ["/libs/two"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands partial-segment root_patterns globs against directory entries", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-partial-"));
    try {
      for (const mod of ["foo-one", "foo-two", "bar", "foo-x"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/foo-*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/foo-?"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a pants.toml symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "other.py"), "y = 2\n");
      const manifest = '[source]\nroot_patterns = ["/libs/one"]\n';
      fs.writeFileSync(path.join(outside, "pants.toml"), manifest);
      fs.mkdirSync(path.dirname(path.join(root, "pants.toml")), { recursive: true });
      fs.symlinkSync(path.join(outside, "pants.toml"), path.join(root, "pants.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "pants.toml"));
      fs.writeFileSync(path.join(root, "pants-manifest.toml"), manifest);
      fs.symlinkSync(path.join(root, "pants-manifest.toml"), path.join(root, "pants.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a symlinked source root under a ** pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-globstar-link-"));
    try {
      fs.mkdirSync(path.join(root, "real", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "real", "one", "client.py"), "x = 1\n");
      fs.mkdirSync(path.join(root, "libs"), { recursive: true });
      fs.symlinkSync(path.join(root, "real", "one"), path.join(root, "libs", "one"), "dir");
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/libs/**\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a root negation excludes earlier includes but not a later re-include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-root-negation-"));
    try {
      for (const mod of ["libs/a", "libs/b", "libs/one"]) {
        fs.mkdirSync(path.join(root, mod), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-/", "/libs/a"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/one", "-/"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not multiply source roots through an in-root symlink cycle", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-cycle-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "a", "python"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "a", "python", "mod.py"), "x = 1\n");
      fs.symlinkSync(path.join(root, "crates"), path.join(root, "crates", "a", "loop"), "dir");
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = [\"/crates/**/python\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("pants negation with re-inclusion (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("direct files in a negated dir stay excluded when a child is re-included", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-negate-"));
    try {
      for (const rel of ["libs/top.py", "libs/legacy/top.py", "libs/legacy/keep/client.py", "libs/legacy/other/client.py"]) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), "value = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-libs/legacy", "/libs/legacy/keep"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("pants anchored vs suffix root_patterns (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("distinguishes anchored Pants patterns from directory suffixes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-suffix-"));
    try {
      for (const dir of ["libs/python", "services/billing/libs/python"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "value = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/python"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["libs/python"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("matches an unanchored suffix below a nine-directory prefix", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-deep-suffix-"));
    try {
      const deep = "a/b/c/d/e/f/g/h/i/libs/python";
      fs.mkdirSync(path.join(root, deep), { recursive: true });
      fs.writeFileSync(path.join(root, deep, "client.py"), "x = 1\n");
      fs.mkdirSync(path.join(root, "libs", "python"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "python", "client.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["libs/python"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("skips a symlink loop root beside a real one instead of crashing the audit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-loop-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "real"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "client.py"), "x = 1\n");
      fs.symlinkSync(path.join(root, "loop"), path.join(root, "loop"));
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/real", "/loop"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("matches a leading globstar at zero directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-globstar-"));
    try {
      for (const dir of ["python", "libs/python"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/**/python"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "top.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/**"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a bracketed pattern in the inline-table root_patterns array", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-inline-bracket-"));
    try {
      for (const dir of ["src/a", "src/b", "libs/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), 'source = { root_patterns = ["/src/[ab]", "/libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), "source = { root_patterns = ['/src/[ab]'] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands a character-class segment in a root pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-class-"));
    try {
      for (const dir of ["libs/a", "libs/b", "libs/c"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[ab]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[!a]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("skips a reversed character-class root pattern instead of aborting discovery", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-reversed-class-"));
    try {
      for (const dir of ["libs/a", "libs/b"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "mod.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[z-a]", "/libs/a"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[z-a]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("a root negation also excludes a default-discovered src tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-root-negation-src-"));
    try {
      for (const mod of ["libs/a", "libs/one", "src"]) {
        fs.mkdirSync(path.join(root, mod), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/one", "-/"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs", "-/", "/libs/a"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a root_patterns decoy inside an inline-table string or nested table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-decoy-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "client.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "extra.py"), "y = 2\n");
      fs.mkdirSync(path.join(root, "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "evil", "client.py"), "z = 3\n");
      fs.writeFileSync(path.join(root, "pants.toml"),
        'source = { note = "x, root_patterns = ["/evil"]", root_patterns = ["/libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"),
        'source = { nested = { root_patterns = ["/evil"] }, root_patterns = ["/libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("matches a leading-bracket character class in root_patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-class-"));
    try {
      for (const mod of ["a", "b"]) {
        fs.mkdirSync(path.join(root, "libs", mod), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[]a]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/[!]a]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read an oversized pants.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "client.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "extra.py"), "y = 2\n");
      fs.writeFileSync(path.join(root, "pants.toml"),
        `[source]\nroot_patterns = ["/libs/one"]\n#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers root patterns from a multi-line inline source table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-multiline-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "client.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "extra.py"), "y = 2\n");
      fs.writeFileSync(path.join(root, "pants.toml"),
        'source = {\n  root_patterns = ["/libs/one"],\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"),
        'source.root_patterns = [\n  "/libs/one",\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "client.py"), "x = 1\n");
      const commented = '[\n  "/libs/one", # first source root\n  "/libs/two",\n]\n';
      fs.writeFileSync(path.join(root, "pants.toml"), "[source]\nroot_patterns = " + commented);
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"), "source.root_patterns = " + commented);
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "pants.toml"),
        'source = {\n  root_patterns = [\n    "/libs/one", # first source root\n    "/libs/two",\n  ],\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ignores a source table inside a multiline string and survives a nested array in the section", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-multiline-decoy-"));
    try {
      for (const rel of ["decoy", "libs/one"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[GLOBAL]\nnote = """\n[source]\nroot_patterns = ["/decoy"]\n"""\n[source]\narr = [\n  [1]\n]\nroot_patterns = ["/libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("treats ^ as a literal character in a root pattern character class", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-caret-class-"));
    try {
      for (const name of ["^", "a", "b"]) {
        fs.mkdirSync(path.join(root, "libs", name), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", name, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns = ["/libs/[^a]"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers roots appended with root_patterns.add alongside direct patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pants-root-add-"));
    try {
      for (const rel of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.py"), "x = 1\n");
      }
      fs.writeFileSync(path.join(root, "pants.toml"), '[source]\nroot_patterns.add = ["/libs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pants.toml"),
        '[source]\nroot_patterns = ["/libs/one"]\nroot_patterns.add = ["/libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pants.toml"), 'source.root_patterns.add = ["/libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
