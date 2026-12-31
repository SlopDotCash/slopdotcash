import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("lerna packages discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Lerna packages and honours negated package patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "lerna.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("defaults only an absent packages field, honours a single string, and re-includes after a negation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-edge-"));
    try {
      for (const rel of ["packages/one", "libs/skip", "libs/skip/keep", "libs/two"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "packages", "one", "root.ts"), "export const root = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: [] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), "{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ version: "independent" }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: "libs/two" }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip", "libs/skip/keep"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("uses the packages default when lerna.json declares no packages and no useWorkspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-modern-"));
    try {
      for (const rel of ["libs/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ version: "independent" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.mkdirSync(path.join(root, "packages", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: false }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses absolute and parent-escaping patterns, symlinked packages outside the root, and defers on useWorkspaces", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-contained-"));
    const root = path.join(base, "root");
    try {
      for (const rel of ["root/libs/real", "outside/pkg"]) {
        fs.mkdirSync(path.join(base, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(base, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.symlinkSync(path.join(base, "outside", "pkg"), path.join(root, "libs", "link"), "dir");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["../outside/*", "/etc/*", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true, packages: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("refuses a package whose src symlinks outside the root but keeps normal and root-layout packages", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-src-link-"));
    const root = path.join(base, "root");
    try {
      fs.mkdirSync(path.join(root, "libs", "real", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "src", "index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(root, "libs", "linked"), { recursive: true });
      fs.mkdirSync(path.join(base, "outside-src"), { recursive: true });
      fs.writeFileSync(path.join(base, "outside-src", "index.ts"), "export const outside = 1;\n");
      fs.symlinkSync(path.join(base, "outside-src"), path.join(root, "libs", "linked", "src"), "dir");
      fs.mkdirSync(path.join(root, "libs", "no-src"), { recursive: true });
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "libs", "root-layout"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "root-layout", "index.ts"), "export const rootLayout = 1;\n");
      fs.mkdirSync(path.join(root, "libs", "nested", "inner"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "nested", "inner", "deep.ts"), "export const deep = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("reads package.json workspaces under useWorkspaces and negates non-canonical spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-usews-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*", "!libs/two"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: { packages: ["libs/one"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "package.json"));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/./one", "libs//two", "!libs/one", "!libs/two"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads lerna.json and package.json saved with a UTF-8 BOM", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-bom-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), "\uFEFF" + JSON.stringify({ packages: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), "\uFEFF" + JSON.stringify({ useWorkspaces: true }));
      fs.writeFileSync(path.join(root, "package.json"), "\uFEFF" + JSON.stringify({ workspaces: ["libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), "\uFEFF{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands brace patterns in positive and negated package patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-brace-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/{one,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/{skip,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps literal brace and extglob Cargo workspace member directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-cargo-literal-"));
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
  it("does not read a lerna.json or useWorkspaces package.json symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(outside, "lerna.json"), JSON.stringify({ packages: ["libs/*"] }));
      fs.symlinkSync(path.join(outside, "lerna.json"), path.join(root, "lerna.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "lerna.json"));
      fs.writeFileSync(path.join(root, "lerna-config.json"), JSON.stringify({ packages: ["libs/*"] }));
      fs.symlinkSync(path.join(root, "lerna-config.json"), path.join(root, "lerna.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "lerna.json"));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true }));
      fs.writeFileSync(path.join(outside, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      fs.symlinkSync(path.join(outside, "package.json"), path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("honours a negation that names a symlinked alias of a discovered package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-negation-alias-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.symlinkSync(path.join(root, "libs", "one"), path.join(root, "libs", "alias"));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/alias"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("invents no packages when useWorkspaces package.json is invalid", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-invalid-ws-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true }));
      fs.writeFileSync(path.join(root, "package.json"), "{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: [] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a negation listed before the positive pattern and a root package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-negation-first-"));
    try {
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!libs/skip", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export const root = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["./"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a negation-first symlinked alias of a later glob match", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-negation-first-alias-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.symlinkSync(path.join(root, "libs", "one"), path.join(root, "libs", "alias"));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!libs/alias", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a negated nested package out of a root-layout parent's recursive scan", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-nested-negation-"));
    try {
      for (const dir of ["libs/parent", "libs/parent/plugins/keep", "libs/parent/plugins/excluded"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: dir, version: "1.0.0" }));
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export const source = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({
        version: "independent",
        packages: ["libs/*", "libs/*/plugins/*", "!libs/parent/plugins/excluded"],
      }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "libs/parent/plugins/excluded/keep"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/parent/plugins/excluded/keep/index.ts"), "export const source = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({
        version: "independent",
        packages: ["libs/*", "libs/*/plugins/*", "!libs/parent/plugins/excluded", "libs/parent/plugins/excluded/keep"],
      }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("uses the packages default when useWorkspaces is absent, not package.json workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-absent-uws-"));
    try {
      for (const rel of ["packages/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*"] }));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ version: "1.0.0" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "packages"), { recursive: true, force: true });
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ version: "1.0.0" }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("an explicit ignoreDirs entry wins over a lerna re-included package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-ignore-wins-"));
    try {
      for (const rel of ["libs/two", "libs/skip", "libs/skip/keep"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip", "libs/skip/keep"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      expect(auditExternalServices(root, { ignoreDirs: ["libs/skip"] }).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("re-includes a negated package when a later glob matches it again, in order", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-reinclude-"));
    try {
      for (const dir of ["libs/one", "libs/skip"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!libs/skip", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a root package declared as dot or dot-slash with no src directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-root-"));
    try {
      fs.writeFileSync(path.join(root, "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["./"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("invents no declared packages when useWorkspaces has no readable package.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-useworkspaces-fallback-"));
    try {
      for (const rel of ["custom/one", "custom/two"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true, packages: ["custom/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), "{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["custom/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a src-layout package re-included after its parent was negated", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-reinclude-src-"));
    try {
      fs.mkdirSync(path.join(root, "packages/a/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages/a/src/mod.py"), "export const a = 1;\n");
      fs.mkdirSync(path.join(root, "packages/b/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages/b/src/mod.py"), "export const b = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["packages/*", "!packages", "packages/a"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("re-includes every package a glob negation matched when a later glob matches again", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-glob-neg-reinclude-"));
    try {
      for (const dir of ["libs/one", "libs/skip"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/one", "!libs/*", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/one", "!libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("honours a glob negation first, gates root candidates, preserves pnpm roots, and defers useWorkspaces without workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-1804-"));
    try {
      for (const rel of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!libs/*", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/*", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "libs/nested/inner"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/nested/inner/deep.ts"), "export const deep = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/nested"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "libs/nested/index.ts"), "export const value = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "libs/nested"), { recursive: true, force: true });
      fs.mkdirSync(path.join(root, "libs/internal/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/internal/src/index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'libs/*'\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*", "!libs/internal"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, "pnpm-workspace.yaml"));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root" }));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: true, packages: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds repeated-brace pattern expansion and still expands ordinary braces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-brace-budget-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "mod.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/" + "{a,b}".repeat(24) + "/*"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(5000);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/{one,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("expands a pure extglob package pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-extglob-"));
    try {
      for (const pkg of ["api", "web", "other"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/@(api|web)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/+(api|web)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("treats a leading extglob negation as a positive package pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-extglob-neg-"));
    try {
      for (const pkg of ["api", "web", "legacy"]) {
        fs.mkdirSync(path.join(root, pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!(legacy)/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["!(legacy)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["*", "!legacy"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses an oversized lerna.json and an oversized package.json under useWorkspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-oversized-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/*"], pad: "x".repeat(1100000) }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ useWorkspaces: true, packages: ["libs/one"] }));
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ workspaces: ["libs/*"], pad: "x".repeat(1100000) }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("expands a package pattern with repeated globstar segments by walking the tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/**/**/**"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("scans root source files beside src for a root package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-root-src-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "index.ts"), "export const root = 1;\n");
      fs.mkdirSync(path.join(root, "libs", "skip", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "skip", "src", "index.ts"), "export const skip = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("expands a small nested extglob and a long plain star run within the work bound", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-nested-extglob-"));
    try {
      for (const pkg of ["one", "two", "three", "other"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/+(one|+(two|three))"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/*********one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses a long run of unclosed braces without a quadratic pre-check", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-unclosed-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/" + "{".repeat(100000), "libs/one"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["libs/" + "@(".repeat(50000), "libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("scans only root files beside src for a non-root package, not sibling directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-pkg-src-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "foo", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "foo", "src", "a.ts"), "export const a = 1;\n");
      fs.writeFileSync(path.join(root, "packages", "foo", "index.ts"), "export const root = 1;\n");
      fs.mkdirSync(path.join(root, "packages", "foo", "examples"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "foo", "examples", "demo.ts"), "export const demo = 1;\n");
      fs.mkdirSync(path.join(root, "packages", "foo", "tools"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "foo", "tools", "gen.ts"), "export const gen = 1;\n");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["packages/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("expands a large brace set and three globstars without dropping the pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-large-pattern-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "a1", "b1", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "a1", "b1", "src", "index.ts"), "export {};\n");
      fs.mkdirSync(path.join(root, "libs", "x", "mid", "y", "deep", "z", "pkg", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "x", "mid", "y", "deep", "z", "pkg", "src", "index.ts"), "export {};\n");
      const aAlts = Array.from({ length: 65 }, (_, i) => `a${i}`).join(",");
      const bAlts = Array.from({ length: 65 }, (_, i) => `b${i}`).join(",");
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: [`libs/{${aAlts}}/{${bAlts}}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/**/mid/**/deep/**/pkg"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a star-heavy segment instead of backtracking in the walker", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-starheavy-"));
    try {
      for (const rel of ["libs/one", "libs/aaaaaaaaab"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const value = 1;\n");
      }
      const heavy = "libs/" + "*a".repeat(9) + "b";
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: [heavy, "libs/one"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("honours escaped literals in the walking fallback for a high-work pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-walk-escape-"));
    try {
      for (const rel of ["libs/a1/b1/lit*eral", "libs/a1/b1/litZZeral", "libs/a1/b1/p,q", "libs/a1/b1/p", "libs/a1/b1/q"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export {};\n");
      }
      const alts = Array.from({ length: 65 }, (_, i) => `a${i}`).join(",");
      const bAlts = Array.from({ length: 65 }, (_, i) => `b${i}`).join(",");
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: [`libs/{${alts}}/{${bAlts}}/lit\\*eral`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: [`libs/{${alts}}/{${bAlts}}/{p\\,q,zzz}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not walk a symlinked directory outside the root or loop through an ancestor symlink in the walking fallback", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-walk-link-"));
    const root = path.join(base, "root");
    try {
      fs.mkdirSync(path.join(root, "packages", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.mkdirSync(path.join(base, "outside", "evil", "src"), { recursive: true });
      fs.writeFileSync(path.join(base, "outside", "evil", "src", "index.ts"), "export const evil = 1;\n");
      fs.symlinkSync(path.join(base, "outside"), path.join(root, "packages", "link"), "dir");
      fs.symlinkSync(path.join(root, "packages"), path.join(root, "packages", "loop"), "dir");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: ["packages/**/**/**"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(base, { recursive: true, force: true }); }
  });

  it("matches a segment of five flat negated extglob groups without treating siblings as nesting", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-flat-neg-"));
    try {
      fs.mkdirSync(path.join(root, "xyz", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "xyz", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["!(a)!(b)!(c)!(d)!(e)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["!(a)".repeat(40)] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers the same Lerna packages with or without a dot segment in a walking-fallback glob", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-dot-"));
    try {
      fs.mkdirSync(path.join(root, "libs/a0/b0/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/a0/b0/src/index.ts"), "export {};\n");
      const a = Array.from({ length: 65 }, (_, i) => "a" + i).join(",");
      const b = Array.from({ length: 65 }, (_, i) => "b" + i).join(",");
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: [`libs/{${a}}/{${b}}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ packages: [`libs/{${a}}/./{${b}}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a comma-less brace group as a literal in the walking fallback", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-brace-literal-"));
    try {
      for (const rel of ["libs/{one}/lit*eral", "libs/one/lit*eral"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "libs/one/lit*eral/src/extra.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "lerna.json"),
        JSON.stringify({ packages: ["libs/{one}/lit\\*eral"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("does not defer to package.json workspaces when useWorkspaces is false", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-lerna-defer-"));
    try {
      for (const rel of ["packages/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      fs.writeFileSync(path.join(root, "lerna.json"), JSON.stringify({ useWorkspaces: false, packages: ["packages/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
