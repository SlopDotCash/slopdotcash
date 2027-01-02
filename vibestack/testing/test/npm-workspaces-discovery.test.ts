import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("npm workspaces discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers package.json workspaces in array and object form and honours negations", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: { packages: ["libs/one", "libs/two"], nohoist: ["x"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("falls back when no usable workspace survives, refuses ../ escapes, and dedupes overlaps", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-edge-"));
    const root = path.join(base, "root");
    try {
      for (const dir of ["packages/x/src", "libs/one/src", "libs/two/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "..", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(base, "outside", "pkg", "src"), { recursive: true });
      fs.writeFileSync(path.join(base, "outside", "pkg", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(base, "outside", "pkg", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["!libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [42, null] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["../outside/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "libs/one", "libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("unions pnpm and package.json workspaces and keeps the root package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-union-"));
    try {
      for (const rel of ["src", "libs/one/src", "apps/web/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "index.ts"), "export {};\n");
        if (rel !== "src") fs.writeFileSync(path.join(root, rel, "..", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'apps/*'\n");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [".", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours exclusions spelled with interior ./ or doubled slashes and dedupes those spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-spelling-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/./skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs//skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/one", "libs/./one", "libs//one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("treats an explicit empty workspaces list as no workspaces, not as absent", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-empty-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("lets an exclusion pattern exclude a literal include and honours pnpm exclusions across files", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-cross-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/one", "libs/two", "!libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - 'libs/*'\n  - '!libs/skip'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "pnpm-workspace.yaml"));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/**"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not fall back to packages/ when every declared workspace is excluded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-all-excluded-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "only", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "only", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "only", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*", "!packages/only"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands a brace workspace pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-brace-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/{one,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["{libs/one,libs/two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses an absolute workspace pattern instead of reinterpreting it as root-relative", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-absolute-"));
    try {
      for (const dir of ["libs/one", "libs/skip", "packages/only"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["/libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["//libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!/libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/./one", "libs//skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("matches an exclusion with many globstar segments without hanging", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-globstar-"));
    try {
      const deep = "a/b/c/d/e/f/g/h/i/j/k/l";
      fs.mkdirSync(path.join(root, deep, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, deep, "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, deep, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 2;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const globstar = Array.from({ length: 12 }, () => "**").join("/");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["a/**", "libs/*", `!${globstar}/nomatch`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["a/**", "libs/*", `!${globstar}/l`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a workspace package symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.mkdirSync(path.join(outside, "src"), { recursive: true });
      fs.writeFileSync(path.join(outside, "src", "index.ts"), "export const x = 1;\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("applies workspace patterns in declaration order, so a later positive re-includes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-order-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/skip", "libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/skip", "libs/skip", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads package.json workspaces saved with a UTF-8 BOM", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-bom-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), "\uFEFF" + JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), "\uFEFF" + JSON.stringify({ name: "root", workspaces: { packages: ["libs/one"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans extglob workspaces and excludes a negated package reached through an in-root symlink alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-extglob-"));
    try {
      for (const name of ["web", "worker", "docs", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", name, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", name, "package.json"), JSON.stringify({ name }));
        fs.writeFileSync(path.join(root, "libs", name, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", name, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.symlinkSync(path.join(root, "libs", "skip"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/@(web|worker)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["libs/*", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("applies a negation listed before its include and expands brace workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negfirst-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["!libs/skip", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/{one,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins negated brace and extglob patterns, cross-source negation, non-string entries, and the root workspace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negbrace-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "packages", "only", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "only", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "only", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const pkgJson = path.join(root, "package.json");
      const pnpmYaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/{skip,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/@(skip|two)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pnpmYaml, "packages:\n  - 'libs/*'\n");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["!libs/skip", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(pnpmYaml, "packages:\n  - 'libs/*'\n  - '!libs/skip'\n");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(pnpmYaml);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [123] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export {};\n");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins cross-file exclusion precedence, invalid-only entries, escaping negations, and character-class exclusions", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-crossfile-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "packages", "only", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "only", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "only", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const pkgJson = path.join(root, "package.json");
      const pnpmYaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(pnpmYaml, "packages:\n  - 'libs/*'\n  - '!libs/skip'\n");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(pnpmYaml);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [123, ""] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!../skip", "!/abs"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/[st]*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("matches brace, extglob, and class exclusions without relying on disk expansion, and pins nested and typo cases", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-matcher-"));
    try {
      for (const dir of ["libs/one", "libs/skip/nested", "libs/two", "packages/only"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      const pkgJson = path.join(root, "package.json");
      const pnpmYaml = path.join(root, "pnpm-workspace.yaml");
      fs.writeFileSync(pnpmYaml, "packages:\n  - 'libs/skip/nested'\n  - 'libs/one'\n");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["!libs/{skip,two}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["!libs/@(skip|two)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["!libs/[st]kip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(pnpmYaml);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/skip/nested", "libs/one", "!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/typo-*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["!libs/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps the realpath guard scoped to workspace packages, not the fallback tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-guard-scope-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-guard-outside-"));
    try {
      fs.mkdirSync(path.join(outside, "index.ts"), { recursive: true });
      fs.rmSync(path.join(outside, "index.ts"), { recursive: true });
      fs.writeFileSync(path.join(outside, "index.ts"), "export {};\n");
      fs.mkdirSync(path.join(root, "packages", "linked"), { recursive: true });
      fs.symlinkSync(outside, path.join(root, "packages", "linked", "src"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("requires the suffix after a negated extglob and pins a dot inside braces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negextglob-suffix-"));
    try {
      for (const pkg of ["keep-old", "skip-old", "keep", "xzy", "xay", "xzz", "skip", "one"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      const pkgJson = path.join(root, "package.json");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/!(skip)-old"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(7);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/x!(a)y"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/{.,skip}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(7);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a nested quantified extglob exclusion instead of compiling a backtracking regex", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-redos-"));
    try {
      for (const pkg of ["one", "a".repeat(30) + "b"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/+(@(a|aa))"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("falls back when a declared positive pattern expands to nothing, but not when all expanded dirs are negated", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-ws-nothing-"));
    try {
      for (const dir of ["packages/x/src", "libs/one/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["missing/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps discovering after the bounded segment cache evicts its oldest entries", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-cache-bound-"));
    try {
      const patterns: string[] = [];
      for (let i = 0; i < 260; i++) {
        patterns.push(`pkg${i}/*`);
        fs.mkdirSync(path.join(root, `pkg${i}`, "a", "src"), { recursive: true });
        fs.writeFileSync(path.join(root, `pkg${i}`, "a", "src", "mod.py"), "VALUE = 1\n");
        fs.writeFileSync(path.join(root, `pkg${i}`, "a", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: patterns }));
      expect(auditExternalServices(root).scannedFiles).toBe(260);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: ["pkg0/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a malformed reversed-range character class instead of crashing the audit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-bad-class-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/[z-a]"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/[z-a]"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("treats a brace inside a character class as a literal segment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-class-brace-"));
    try {
      for (const pkg of ["{", "one"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/[{]"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds repeated brace groups instead of expanding them without limit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-brace-bound-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [`libs/${"{a,b}".repeat(30)}`, `libs/${"@(a|b)".repeat(30)}`, "packages/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a package.json symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(outside, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      fs.symlinkSync(path.join(outside, "package.json"), path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "package.json"));
      fs.writeFileSync(path.join(root, "workspace-config.json"), JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      fs.symlinkSync(path.join(root, "workspace-config.json"), path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("bounds a repeated-brace negation instead of backtracking in the exclusion matcher", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negation-bound-"));
    try {
      const dir = `packages/${"a".repeat(29)}b`;
      fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*", `!packages/${"{a,aa}".repeat(30)}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a nested quantified extglob include instead of handing it to the globber unbounded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-redos-include-"));
    try {
      for (const pkg of ["one", "a".repeat(30) + "b"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      const pkgJson = path.join(root, "package.json");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/+(@(a|aa))"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/@(one|two)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps simple quantified extglob alternations for every sigil and refuses only nested ones", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-extglob-sigils-"));
    try {
      for (const name of ["one", "two", "aa"]) {
        fs.mkdirSync(path.join(root, "libs", name, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", name, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", name, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      const pkgJson = path.join(root, "package.json");
      for (const pat of ["libs/+(one|two)", "libs/?(one|two)"]) {
        fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [pat] }));
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      }
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/one", "libs/?(@(a|aa))"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/?(@(a|aa))"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins the pattern caps at their boundaries and a declared skip-named workspace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-pattern-caps-"));
    try {
      const names = Array.from({ length: 33 }, (_, i) => `d${i}`);
      for (const name of names) {
        fs.mkdirSync(path.join(root, "libs", name, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", name, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", name, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "libs", "two", "a".repeat(11), "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "a".repeat(11), "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "two", "a".repeat(11), "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.mkdirSync(path.join(root, "dist", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "dist", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "dist", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.mkdirSync(path.join(root, "libs", "dist", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "dist", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "dist", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const pkgJson = path.join(root, "package.json");
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [`libs/{${names.slice(0, 32).join(",")}}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(32);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [`libs/{${names.join(",")}}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(33);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/d0", `libs/{one,two}/${"{a,b}".repeat(11)}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/d0", `libs/{one,two}/${"{a,b}".repeat(12)}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["dist"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/{d0,dist}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("npm many-star negation bound (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("refuses a many-plain-star negation instead of backtracking in the exclusion matcher", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-manystar-"));
    try {
      const pkg = "a".repeat(40);
      fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const negation = `!libs/${"*a".repeat(15)}b`;
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", negation] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", `!libs/${pkg}`] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("re-includes an exact scoped directory after a negation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-scoped-"));
    try {
      for (const dir of ["libs/one", "libs/@skip"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/@skip", "libs/@skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a negation-only pnpm packages list as declared, with no fallback scan", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-pnpm-negonly-"));
    try {
      for (const dir of ["packages/excluded", "packages/kept"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - '!packages/excluded'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "pnpm-workspace.yaml"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("expands a negated workspace glob once, not once per discovered dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negation-once-"));
    const original = fs.globSync;
    let negationGlobs = 0;
    try {
      for (let i = 0; i < 12; i++) {
        fs.mkdirSync(path.join(root, "libs", `pkg${i}`, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", `pkg${i}`, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", `pkg${i}`, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/**", "!libs/**/nomatch"] }));
      (fs as any).globSync = (pattern: string, options: unknown) => {
        if (String(pattern).includes("nomatch")) negationGlobs++;
        return (original as any)(pattern, options);
      };
      expect(auditExternalServices(root).scannedFiles).toBe(12);
      expect(negationGlobs <= 2).toBe(true);
    } finally {
      (fs as any).globSync = original;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a negated root workspace pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negroot-"));
    try {
      for (const dir of ["src", "libs/one/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "index.ts"), "export {};\n");
        if (dir !== "src") fs.writeFileSync(path.join(root, dir, "..", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [".", "libs/*", "!."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", "!."] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: [".", "libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a negation-only package.json workspaces list as declared, with no fallback scan", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-negonly-"));
    try {
      for (const dir of ["packages/excluded", "packages/kept"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["!packages/excluded"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["missing/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("re-expands exclusions when the tree changes between audits in one process", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-exclcache-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "kept", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "kept", "src", "index.ts"), "export const v = 1;\n");
      fs.writeFileSync(path.join(root, "packages", "kept", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*", "!packages/secret"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "packages", "secret", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "secret", "src", "index.ts"), "export const s = 1;\n");
      fs.writeFileSync(path.join(root, "packages", "secret", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.symlinkSync(path.join(root, "packages", "secret"), path.join(root, "packages", "alias"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized package.json for workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", pad: "x".repeat(1048576), workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["libs/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("treats a leading extglob negation as a positive workspace pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-extglob-neg-"));
    try {
      for (const pkg of ["app/one", "legacy/two"]) {
        fs.mkdirSync(path.join(root, pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["!(legacy)/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["*/*", "!legacy/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses a negation of very many globstar segments instead of overflowing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      const negation = "!" + Array(100000).fill("**").join("/") + "/nomatch";
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/*", negation] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses a long run of unclosed braces without a quadratic pre-check", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-unclosed-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/" + "{".repeat(100000), "libs/one"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["libs/" + "@(".repeat(50000), "libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a quantified extglob alternation exclusion across sources", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-extglob-exclusion-"));
    try {
      for (const dir of ["libs/one/nested", "libs/two/nested", "libs/keep"]) {
        fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"),
        "packages:\n  - 'libs/one/nested'\n  - 'libs/two/nested'\n  - 'libs/keep'\n");
      const pkgJson = path.join(root, "package.json");
      for (const pat of ["!libs/?(one|two)", "!libs/+(one|two)", "!libs/*(one|two)"]) {
        fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: [pat] }));
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
      fs.writeFileSync(pkgJson, JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/?(one|two)"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("caps globstar workspace expansion instead of enumerating the whole tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-globstar-cap-"));
    try {
      for (let i = 0; i < 2100; i++) {
        const dir = path.join(root, "libs", `d${String(i).padStart(4, "0")}`, "src");
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(dir, "..", "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["libs/**"] }));
      const started = Date.now();
      const scanned = auditExternalServices(root).scannedFiles;
      expect(scanned).toBeGreaterThan(0);
      expect(scanned).toBeLessThan(2100);
      expect(Date.now() - started).toBeLessThan(10000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("honours brace and character-class workspace exclusions", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-brace-excl-"));
    try {
      for (const pkg of ["one", "two", "three", "keep"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/{one,two}", "!libs/thre[e]"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not treat a glob match without a package.json as a workspace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-glob-nopkg-"));
    try {
      for (const pkg of ["one", "docs"]) {
        fs.mkdirSync(path.join(root, "packages", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "packages", pkg, "src", "index.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "packages", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/docs"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats a comma-less brace group as a literal in a workspace exclusion", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-brace-literal-"));
    try {
      for (const rel of ["libs/{one}", "libs/one", "libs/keep"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, rel, "package.json"), JSON.stringify({ name: "pkg", version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "libs/one/src/extra.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", workspaces: ["libs/*", "!libs/{one}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });


  it("discovers nothing for a nohoist-only object form and counts an overlapped member once", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-npm-nohoist-"));
    try {
      for (const pkg of ["a", "b"]) {
        fs.mkdirSync(path.join(root, "packages", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "packages", pkg, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, "packages", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: { nohoist: ["x"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: { packages: "packages/*" } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: { packages: null } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", workspaces: ["packages/*", "packages/a"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
