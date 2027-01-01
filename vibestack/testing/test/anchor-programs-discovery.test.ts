import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("anchor programs discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Anchor program crates under programs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-"));
    try {
      for (const prog of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers program crates declared in Anchor.toml [workspace] members outside programs", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-declared-"));
    const root = path.join(parent, "project");
    try {
      for (const rel of ["programs/one", "programs/excluded", "other_place/my_program", "crates/extra"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.mkdirSync(path.join(parent, "escape", "src"), { recursive: true });
      fs.writeFileSync(path.join(parent, "escape", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(
        path.join(root, "Anchor.toml"),
        "[programs.localnet]\nmy_program = \"11111111111111111111111111111111\"\n" +
          "[workspace]\nmembers = [\"programs/*\", \"other_place/my_program\", \"crates/extra\", \"../escape\"]\n" +
          "exclude = [\"programs/excluded\"]\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });

  it("discovers a symlinked program directory under programs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-link-"));
    try {
      fs.mkdirSync(path.join(root, "shared", "linked", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "linked", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs"), { recursive: true });
      fs.symlinkSync(path.join(root, "shared", "linked"), path.join(root, "programs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\nlinked = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a custom [lib] path, excludes exactly, and still enumerates programs for a malformed Anchor.toml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-lib-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "custom", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "custom", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "custom", "Cargo.toml"), "[lib]\npath = \"entry/lib.rs\"\n");
      for (const rel of ["crates/parent", "crates/parent/nested"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(
        path.join(root, "Anchor.toml"),
        "[workspace]\nmembers = [\".\", \"crates/parent\", \"crates/parent/nested\"]\nexclude = [\"crates/parent\"]\n",
      );
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "this is [not valid toml\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "Anchor.toml"));
      fs.mkdirSync(path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a symlinked program directory pointing outside the root", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-escape-"));
    const root = path.join(parent, "project");
    try {
      fs.mkdirSync(path.join(parent, "outside", "src"), { recursive: true });
      fs.writeFileSync(path.join(parent, "outside", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs", "inside", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "inside", "src", "lib.rs"), "pub fn run() {}\n");
      fs.symlinkSync(path.join(parent, "outside"), path.join(root, "programs", "escape"), "dir");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\nescape = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });
  it("scans a root crate custom [lib] path for '.' and './' workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-root-lib-"));
    try {
      fs.mkdirSync(path.join(root, "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[lib]\npath = \"entry/lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\".\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"./\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"./\"]\nexclude = [\"./\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits a Rust module beside the custom root crate lib entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-root-module-"));
    try {
      fs.mkdirSync(path.join(root, "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "entry", "lib.rs"), "mod helpers;\n");
      fs.writeFileSync(path.join(root, "entry", "helpers.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[lib]\npath = \"entry/lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\".\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits a root-level library file and a commented multiline root member", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-root-file-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-root-outside-"));
    try {
      fs.writeFileSync(path.join(root, "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[package]\nname = \"program\"\n[lib]\npath = \"lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\".\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[package]\nname = \"program\"\n[lib]\npath = \"entry/lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\n  \"./\" # root crate\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(outside, "lib.rs"), "pub fn run() {}\n");
      fs.rmSync(path.join(root, "lib.rs"));
      fs.symlinkSync(path.join(outside, "lib.rs"), path.join(root, "lib.rs"));
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[lib]\npath = \"lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\".\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("honours a commented workspace header and non-canonical exclude spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-commented-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "lib.rs"), "pub fn root() {}\n");
      fs.mkdirSync(path.join(root, "programs", "excluded", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "excluded", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace] # anchor workspace\nmembers = [\"./\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace] # ws\nmembers = [\".\"]\nexclude = [\"./\", \"programs//excluded\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nexclude = [\"programs/./excluded\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a quoted workspace header and quoted members and exclude keys", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-quoted-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "extra", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "extra", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "crates", "skip", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "skip", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "lib.rs"), "pub fn root() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), '["workspace"]\n"members" = ["crates/extra", "crates/skip", "."]\n\'exclude\' = ["crates/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "['workspace'] # ws\n'members' = [\".\", \"crates/extra\"]\n\"exclude\" = [\".\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a root member spelled only inside a comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-comment-root-"));
    try {
      fs.mkdirSync(path.join(root, "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "entry", "lib.rs"), "pub fn root() {}\n");
      fs.writeFileSync(path.join(root, "Cargo.toml"), "[lib]\npath = \"entry/lib.rs\"\n");
      fs.mkdirSync(path.join(root, "programs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\n  \"programs/one\", # \"./\" is not a member\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"./\", \"programs/one\"]\nexclude = [\n  \"programs/one\", # \"./\" is not excluded\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an inline or dotted lib path and ignores a src regular file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-inline-lib-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), "lib = { path = \"entry/lib.rs\" }\n[package]\nname = \"one\"\n");
      fs.mkdirSync(path.join(root, "programs", "two", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "two", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "two", "Cargo.toml"), "lib.path = \"entry/lib.rs\"\n[package]\nname = \"two\"\n");
      fs.mkdirSync(path.join(root, "programs", "three"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "three", "src"), "pub fn not_a_dir() {}\n");
      fs.mkdirSync(path.join(root, "programs", "four", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "four", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "four", "Cargo.toml"), "[package]\nname = \"four\"\n[dependencies]\nlib = { path = \"entry/lib.rs\" }\n");
      fs.mkdirSync(path.join(root, "programs", "five", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "five", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "five", "Cargo.toml"), "[package]\nname = \"five\"\nlib = { path = \"entry/lib.rs\" }\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/one\", \"programs/two\", \"programs/three\", \"programs/four\", \"programs/five\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("honours an exclude glob that expansion alone cannot expand", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-exclude-glob-"));
    try {
      for (const prog of ["one", "skipme"]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/*\"]\nexclude = [\"programs/skip*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/*\"]\nexclude = [\"programs/**\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not double-scan a custom lib dir nested inside src", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-nested-lib-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "src", "nested"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "src", "nested", "lib.rs"), "pub fn nested() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), "[lib]\npath = \"src/nested/lib.rs\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/one\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a symlinked Cargo.toml outside the root for its lib path, and refuses backslash escapes", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-cargo-link-"));
    const root = path.join(base, "root");
    try {
      for (const dir of ["programs/one/src", "programs/one/custom", "outside"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "programs/one/src/lib.rs"), "pub fn a() {}\n");
      fs.writeFileSync(path.join(root, "programs/one/custom/lib.rs"), "pub fn b() {}\n");
      fs.writeFileSync(path.join(root, "programs/one/custom/extra.rs"), "pub fn c() {}\n");
      fs.writeFileSync(path.join(base, "Cargo.toml"), '[lib]\npath = "custom/lib.rs"\n');
      fs.symlinkSync(path.join(base, "Cargo.toml"), path.join(root, "programs/one/Cargo.toml"));
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs\\\\..\\\\outside"]\n');
      fs.mkdirSync(path.join(root, "outside/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "outside/src/lib.rs"), "pub fn d() {}\n");
      fs.writeFileSync(path.join(root, "outside/src/extra.rs"), "pub fn e() {}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("does not follow an Anchor.toml symlinked outside the root", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-toml-link-"));
    const root = path.join(base, "root");
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn a() {}\n");
      fs.writeFileSync(path.join(base, "Anchor.toml"), '[workspace]\nmembers = ["programs/one"]\n');
      fs.symlinkSync(path.join(base, "Anchor.toml"), path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "Anchor.toml"));
      fs.writeFileSync(path.join(root, "real-anchor.toml"), '[workspace]\nmembers = ["programs/one"]\n');
      fs.symlinkSync(path.join(root, "real-anchor.toml"), path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("keeps a crate-root lib separate from Cargo examples", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-crate-root-lib-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "programs", "one", "examples"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "program.rs"), "pub fn entry() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "examples", "demo.rs"), 'const URL: &str = "https://demo.example.com";\n');
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), '[package]\nname = "one"\n\n[lib]\npath = "program.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      const audit = auditExternalServices(root);
      expect(audit.scannedFiles).toBe(2);
      expect(audit.ok).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers workspace members in inline-table and dotted-key forms", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-inline-ws-"));
    try {
      for (const rel of ["crates/extra", "crates/skip"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), 'workspace = { members = ["crates/extra", "crates/skip"], exclude = ["crates/skip"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), 'workspace.members = ["crates/extra", "crates/skip"]\nworkspace.exclude = ["crates/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not scan a programs crate the declared members list omits", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-members-"));
    try {
      for (const dir of ["crates/extra", "programs/legacy"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "lib.rs"), "pub fn x() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["crates/extra"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "lib.rs"), "pub fn x() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = [".", "crates/extra"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["."]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits a program crate once when an in-root symlink alias names it again", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-alias-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "foo", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "foo", "src", "lib.rs"), "pub fn run() {}\n");
      fs.symlinkSync(path.join(root, "programs", "foo"), path.join(root, "programs", "alias"), "dir");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\nfoo = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/foo\", \"programs/alias\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes TOML basic-string escapes in member and lib paths, and refuses an invalid escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-escape-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "app", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "app", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "crates", "extra", "code"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "extra", "code", "lib.rs"), "pub fn extra() {}\n");
      fs.writeFileSync(path.join(root, "crates", "extra", "Cargo.toml"), '[lib]\npath = "code/\\u006cib.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs/\\u0061pp", "crates/extra"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs/\\qpp", "crates/extra"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits an ancestor lib file without scanning the whole ancestor, and reads members under a commented workspace header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-ancestor-lib-"));
    try {
      for (const rel of ["programs/foo/src", "programs/excluded/src", "crates/extra/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "programs", "shared.rs"), "pub fn shared() {}\n");
      fs.writeFileSync(path.join(root, "programs", "foo", "Cargo.toml"), '[lib]\npath = "../shared.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs/foo"]\nexclude = ["programs/excluded"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "crates", "extra", "src", "more.rs"), "pub fn more() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace] # ws\nmembers = ["crates/extra"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not scan a custom lib dir whose lib file is missing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-missing-lib-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs", "custom", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "custom", "entry", "other.rs"), "pub fn other() {}\n");
      fs.writeFileSync(path.join(root, "programs", "custom", "Cargo.toml"), '[lib]\npath = "entry/lib.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "programs", "custom", "entry", "lib.rs"), "pub fn custom() {}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a nested inline table before the real members key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-nested-"));
    try {
      for (const prog of ["crates/evil", "programs/a"]) {
        fs.mkdirSync(path.join(root, prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace = { metadata = { members = ["crates/evil"] }, members = ["programs/a"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace = { metadata = { exclude = ["programs/a"] }, members = ["programs/a", "crates/evil"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a multiline inline lib table", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-lib-multi-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "entry"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "entry", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), "lib = {\n  path = \"entry/lib.rs\",\n}\n[package]\nname = \"one\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/one\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("matches a many-globstar exclude pattern without backtracking and still excludes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-globstar-"));
    try {
      for (const prog of ["one", "two", "a".repeat(40)]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      const many = `${"**/".repeat(40)}programs/one`;
      const ambiguous = `programs/${"**a".repeat(25)}**b`;
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        `[workspace]\nmembers = ["programs/*"]\nexclude = ["${many}", "${ambiguous}"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not read an oversized Anchor.toml or program Cargo.toml whole", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-cap-"));
    try {
      for (const rel of ["programs/one", "programs/two", "crates/extra"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      const pad = `#${"x".repeat(1048576)}\n`;
      fs.writeFileSync(path.join(root, "Anchor.toml"), `[workspace]\nmembers = ["crates/extra"]\n${pad}`);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "crates"), { recursive: true, force: true });
      fs.rmSync(path.join(root, "programs", "two"), { recursive: true, force: true });
      fs.mkdirSync(path.join(root, "programs", "one", "custom"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "custom", "lib.rs"), "pub fn custom() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), `[lib]\npath = "custom/lib.rs"\n${pad}`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("excludes members under an excluded ancestor directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-ancestor-"));
    try {
      for (const rel of ["programs/one", "programs/two", "crates/extra"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/*\", \"crates/extra\"]\nexclude = [\"programs\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a plain doubled-slash member without mangling it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-doubleslash-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs//one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds brace expansion work in workspace members instead of hanging", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-brace-work-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "extra", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "extra", "src", "lib.rs"), "pub fn run() {}\n");
      const huge = "programs/" + "{a0,a1,a2,a3,a4,a5,a6,a7,a8,a9}".repeat(5) + "/*";
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        `[workspace]\nmembers = ["${huge}", "crates/extra"]\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a literal slash-u member spelling instead of decoding it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-literal-"));
    try {
      for (const rel of ["programs/one", "programs//u006fne"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        '[workspace]\nmembers = ["programs//u006fne"]\nexclude = ["programs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses an unbounded globstar workspace member instead of enumerating the tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-globstar-member-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "one", "src", "lib.rs"), "pub fn run() {}\n");
      for (const pat of ["**/*", "crates/**", "**", "**{,}/*", "{**/,crates/}one", "crates/**{,}"]) {
        fs.writeFileSync(path.join(root, "Anchor.toml"), `[workspace]\nmembers = ["${pat}"]\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(0);
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["crates/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "Anchor.toml"));
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/**"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a declared root member as authoritative over programs enumeration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-root-member-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs", "legacy", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "legacy", "src", "lib.rs"), "pub fn legacy() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["./"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["."]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not cap an existing Cargo workspace expansion at the Anchor result limit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-cargo-cap-"));
    try {
      for (let index = 0; index < 4097; index++) {
        const src = path.join(root, "crates", `crate-${index}`, "src");
        fs.mkdirSync(src, { recursive: true });
        fs.writeFileSync(path.join(src, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(4097);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ignores comments in dotted workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-dotted-comment-"));
    try {
      for (const name of ["one", "two"]) {
        const src = path.join(root, "programs", name, "src");
        fs.mkdirSync(src, { recursive: true });
        fs.writeFileSync(path.join(src, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = [\n  "programs/one",\n  # "programs/two",\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = [\n  # ] "programs/two",\n  "programs/one",\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("expands a brace-only workspace member pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-brace-member-"));
    try {
      for (const name of ["foo", "bar"]) {
        const src = path.join(root, "programs", name, "src");
        fs.mkdirSync(src, { recursive: true });
        fs.writeFileSync(path.join(src, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), 'workspace.members = ["programs/{foo,bar}"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("keeps a decoded quote or backslash inside its member string and refuses an extglob globstar member", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-esc-member-"));
    try {
      for (const name of ["one", "two"]) {
        const src = path.join(root, "programs", name, "src");
        fs.mkdirSync(src, { recursive: true });
        fs.writeFileSync(path.join(src, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = ["programs\\u0022/two", "programs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = ["programs\\u005c/two", "programs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = ["programs/+(**)/src", "programs/one"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps an escaped member after a comment holding an apostrophe, and excludes extglob ancestors", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-comment-extglob-"));
    try {
      for (const name of ["one", "two"]) {
        const src = path.join(root, "crates", name, "src");
        fs.mkdirSync(src, { recursive: true });
        fs.writeFileSync(path.join(src, "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        "# Team's program crates\n" + 'workspace.members = ["crates/\\u006fne"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = ["crates/@(one|two)"]\nworkspace.exclude = ["crates"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        'workspace.members = ["crates/@(one|two)"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("scans only the src dir of a program crate literally named src, not its examples", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-src-crate-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "src", "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "programs", "src", "examples"), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "src", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "src", "examples", "demo.rs"), "fn main() {}\n");
      fs.writeFileSync(path.join(root, "programs", "src", "Cargo.toml"), "[package]\nname = \"src\"\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\nsrc = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"programs/*\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        "[programs.localnet]\nsrc = \"11111111111111111111111111111111\"\n[workspace]\nexclude = [\"programs/src\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.mkdirSync(path.join(root, "crates", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates", "one", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[workspace]\nmembers = [\"crates/one/src\"]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps an explicitly listed nested crate named src when only its parent is excluded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "anchor-exact-exclude-"));
    try {
      fs.mkdirSync(path.join(root, "crates/parent/src/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "crates/parent/src/Cargo.toml"), '[package]\nname = "nested"\nversion = "0.1.0"\n');
      fs.writeFileSync(path.join(root, "crates/parent/src/src/lib.rs"), "pub fn run() {}\n");
      const anchor = path.join(root, "Anchor.toml");
      const members = '[workspace]\nmembers = ["crates/parent/src"]\n';
      fs.writeFileSync(anchor, members);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(anchor, members + 'exclude = ["crates/parent"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(anchor, members + 'exclude = ["crates/parent/src"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps literal brace and extglob Cargo workspace member directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-cargo-literal-"));
    try {
      for (const rel of ["crates/{stable,next}", "crates/@(stable|next)"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"),
        '[workspace]\nmembers = ["crates/{stable,next}", "crates/@(stable|next)"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a custom [lib] path containing an escaped quote in every spelling", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-lib-quote-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one", 'entry"dir'), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "one", 'entry"dir', "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs", "two", 'entry"dir'), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "two", 'entry"dir', "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs", "three", 'entry"dir'), { recursive: true });
      fs.writeFileSync(path.join(root, "programs", "three", 'entry"dir', "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), '[lib]\npath = "entry\\"dir/lib.rs"\n');
      fs.writeFileSync(path.join(root, "programs", "two", "Cargo.toml"), 'lib = { path = "entry\\"dir/lib.rs" }\n[package]\nname = "two"\n');
      fs.writeFileSync(path.join(root, "programs", "three", "Cargo.toml"), 'lib.path = "entry\\"dir/lib.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("excludes one program by exact path from a glob member and reads a lib path elsewhere in the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-exact-exclude-"));
    try {
      for (const prog of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"),
        '[workspace]\nmembers = ["programs/*"]\nexclude = ["programs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("reads a lib path pointing elsewhere inside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-lib-elsewhere-"));
    try {
      fs.mkdirSync(path.join(root, "programs", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "shared"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "lib.rs"), "pub fn shared() {}\n");
      fs.writeFileSync(path.join(root, "programs", "one", "Cargo.toml"), '[lib]\npath = "../../shared/lib.rs"\n');
      fs.writeFileSync(path.join(root, "Anchor.toml"), '[workspace]\nmembers = ["programs/*"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
