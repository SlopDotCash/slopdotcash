import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("nx source root discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Nx projects from workspace.json sourceRoot and root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { one: { root: "libs/one", sourceRoot: "libs/one/src" }, two: { root: "libs/two" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "workspace.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers root-level sources when sourceRoot is omitted and no src directory exists", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-rootlevel-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"), JSON.stringify({ name: "one" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { two: { root: "libs/two" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "inner.ts"), "export const y = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers modern project.json projects and pins string, malformed, backslash and root sourceRoot forms", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-modern-"));
    try {
      for (const rel of ["apps/web/src", "libs/core/lib", "libs/legacy/src", "libs/rooty", "libs/win/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "apps", "web", "project.json"), JSON.stringify({ name: "web" }));
      fs.writeFileSync(path.join(root, "libs", "core", "project.json"), JSON.stringify({ name: "core", sourceRoot: "libs/core/lib" }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { legacy: "libs/legacy", rooty: { root: "libs/rooty", sourceRoot: "libs/rooty" }, win: { root: "libs/win", sourceRoot: "libs\\\\win\\\\src" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(5);
      fs.writeFileSync(path.join(root, "workspace.json"), "{ not json");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: ["libs/legacy"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("finds project.json outside apps/libs and nested deeper, and an empty sourceRoot falls back to root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-wide-"));
    try {
      for (const rel of ["packages/foo/src", "libs/group/bar/src", "libs/empty/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "packages", "foo", "project.json"), JSON.stringify({ name: "foo" }));
      fs.writeFileSync(path.join(root, "libs", "group", "bar", "project.json"), JSON.stringify({ name: "bar" }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { empty: { root: "libs/empty", sourceRoot: "" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "libs", "empty", "project.json"), JSON.stringify({ name: "empty", root: "libs/empty", sourceRoot: "  " }));
      fs.rmSync(path.join(root, "workspace.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a root project whose sourceRoot is the workspace root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-root-"));
    try {
      fs.writeFileSync(path.join(root, "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "project.json"), JSON.stringify({ name: "r", sourceRoot: "." }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "project.json"), JSON.stringify({ name: "r", sourceRoot: "./" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "project.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { r: { root: ".", sourceRoot: "." } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { r: { root: ".", sourceRoot: "./" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a project.json nested at depth five and through an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-deep-"));
    try {
      const deep = path.join(root, "libs", "a", "b", "c", "d", "e");
      fs.mkdirSync(path.join(deep, "src"), { recursive: true });
      fs.writeFileSync(path.join(deep, "project.json"), JSON.stringify({ name: "deep" }));
      fs.writeFileSync(path.join(deep, "src", "client.ts"), "export const x = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      const real = path.join(root, "real", "proj");
      fs.mkdirSync(path.join(real, "src"), { recursive: true });
      fs.writeFileSync(path.join(real, "project.json"), JSON.stringify({ name: "linked" }));
      fs.writeFileSync(path.join(real, "src", "client.ts"), "export const y = 2;\n");
      fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a sourceRoot symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"), JSON.stringify({ sourceRoot: "libs/one/src" }));
      fs.mkdirSync(path.join(root, "libs", "linked"), { recursive: true });
      fs.writeFileSync(path.join(outside, "index.ts"), "export const x = 1;\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked", "src"), "dir");
      fs.writeFileSync(path.join(root, "libs", "linked", "project.json"), JSON.stringify({ sourceRoot: "libs/linked/src" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("expands {projectRoot} and {workspaceRoot} tokens in sourceRoot and root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-tokens-"));
    try {
      for (const [dir, count] of [["libs/core/src", 1], ["libs/two/src", 2], ["libs/three/src", 3]] as const) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        for (let i = 0; i < count; i++) fs.writeFileSync(path.join(root, dir, `mod${i}.ts`), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "libs", "core", "project.json"), JSON.stringify({ sourceRoot: "{projectRoot}/src" }));
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: {
        two: { root: "libs/two", sourceRoot: "{projectRoot}/src" },
        three: { root: "{workspaceRoot}/libs/three", sourceRoot: "{workspaceRoot}/libs/three/src" },
      } }));
      expect(auditExternalServices(root).scannedFiles).toBe(6);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers projects from BOM-prefixed workspace.json and project.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-bom-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "workspace.json"), "\uFEFF" + JSON.stringify({ version: 2, projects: { one: { root: "libs/one", sourceRoot: "libs/one/src" } } }));
      fs.writeFileSync(path.join(root, "libs", "two", "project.json"), "\uFEFF" + JSON.stringify({ sourceRoot: "libs/two/src" }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a workspace.json or project.json symlinked outside the root, but reads in-root symlinks", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export {};\n");
      fs.writeFileSync(path.join(outside, "workspace.json"), JSON.stringify({ version: 2, projects: { one: { root: "libs/one", sourceRoot: "libs/one/src" } } }));
      fs.symlinkSync(path.join(outside, "workspace.json"), path.join(root, "workspace.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "workspace.json"));
      fs.writeFileSync(path.join(root, "nx-workspace-config.json"), JSON.stringify({ version: 2, projects: { one: { root: "libs/one", sourceRoot: "libs/one/src" } } }));
      fs.symlinkSync(path.join(root, "nx-workspace-config.json"), path.join(root, "workspace.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "workspace.json"));
      fs.mkdirSync(path.join(root, "libs", "two", "lib"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "lib", "client.ts"), "export {};\n");
      fs.writeFileSync(path.join(outside, "project.json"), JSON.stringify({ sourceRoot: "libs/two/lib" }));
      fs.symlinkSync(path.join(outside, "project.json"), path.join(root, "libs", "two", "project.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "libs", "two", "project.json"));
      fs.writeFileSync(path.join(root, "nx-project-config.json"), JSON.stringify({ sourceRoot: "libs/two/lib" }));
      fs.symlinkSync(path.join(root, "nx-project-config.json"), path.join(root, "libs", "two", "project.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a standalone Nx project with sources at the workspace root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-standalone-"));
    try {
      fs.writeFileSync(path.join(root, "nx.json"), "{}");
      fs.writeFileSync(path.join(root, "project.json"), JSON.stringify({ name: "standalone" }));
      fs.writeFileSync(path.join(root, "client.ts"), "export {};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "main.ts"), "export {};\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores malformed and array project.json instead of scanning them as sources", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-malformed-"));
    try {
      for (const rel of ["libs/bad", "libs/arr", "libs/good"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "libs", "bad", "project.json"), "{not json");
      fs.writeFileSync(path.join(root, "libs", "arr", "project.json"), "[]");
      fs.writeFileSync(path.join(root, "libs", "good", "project.json"), JSON.stringify({ name: "good" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("scans an in-root symlinked Nx project alias only once", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-alias-"));
    try {
      const real = path.join(root, "real", "proj");
      fs.mkdirSync(path.join(real, "src"), { recursive: true });
      fs.writeFileSync(path.join(real, "project.json"), JSON.stringify({ name: "linked" }));
      fs.writeFileSync(path.join(real, "src", "client.ts"), "export const y = 2;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"), "dir");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans only src for a backslash project root without sourceRoot", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-backslash-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "tool.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: { one: { root: "libs\\one" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "workspace.json"));
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"), JSON.stringify({ name: "one", root: "libs\\one" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("counts a source once when Nx aliases a discovered src dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-alias-"));
    try {
      fs.mkdirSync(path.join(root, "apps/web/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "apps/web/src/main.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "nx.json"), "{}");
      fs.symlinkSync("src", path.join(root, "apps/web/source"), "dir");
      fs.mkdirSync(path.join(root, "apps/web"), { recursive: true });
      fs.writeFileSync(path.join(root, "apps/web/project.json"), '{"sourceRoot":"apps/web/source"}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a project.json nested deeper than eight directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-deep9-"));
    try {
      const deep = path.join(root, "a", "b", "c", "d", "e", "f", "g", "h", "i", "proj");
      fs.mkdirSync(path.join(deep, "src"), { recursive: true });
      fs.writeFileSync(path.join(deep, "project.json"), JSON.stringify({ name: "deep" }));
      fs.writeFileSync(path.join(deep, "src", "client.ts"), "export const x = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a workspace-root project declared with an empty-string root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-empty-root-"));
    try {
      fs.writeFileSync(path.join(root, "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "workspace.json"),
        JSON.stringify({ projects: { app: { root: "" } } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read oversized nx workspace or project manifests", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      const pad = "x".repeat(1048576);
      fs.writeFileSync(path.join(root, "workspace.json"),
        JSON.stringify({ projects: { one: "libs/one" }, pad }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "workspace.json"));
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"),
        JSON.stringify({ name: "one", pad }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"),
        JSON.stringify({ name: "one" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("bounds the project.json tree walk by depth", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-depth-"));
    try {
      const deep = path.join(root, ...Array.from({ length: 40 }, (_, i) => `d${i}`), "proj");
      fs.mkdirSync(path.join(deep, "src"), { recursive: true });
      fs.writeFileSync(path.join(deep, "project.json"), JSON.stringify({ name: "deep" }));
      fs.writeFileSync(path.join(deep, "src", "client.ts"), "export const x = 1;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("pins the project.json scan bounds: depth cap and dot directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-bounds-"));
    try {
      const deep = Array.from({ length: 34 }, (_, i) => `d${i}`).join("/");
      for (const rel of ["apps/web", ".tools/app", deep]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, rel, "project.json"), JSON.stringify({ sourceRoot: `${rel}/src` }));
      }
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("resolves a contained .. segment in sourceRoot and refuses one escaping the workspace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-dotdot-"));
    try {
      for (const rel of ["libs/shared/src", "escape/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "project.json"),
        JSON.stringify({ name: "one", sourceRoot: "{projectRoot}/../shared/src" }));
      fs.mkdirSync(path.join(root, "libs", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "two", "project.json"),
        JSON.stringify({ name: "two", sourceRoot: "../escape/src" }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses UNC and drive-relative sourceRoot values instead of auditing an in-root namesake", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-nx-unc-"));
    try {
      for (const rel of ["server/share/src", "libs/one/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "workspace.json"), JSON.stringify({ version: 2, projects: {
        unc: { sourceRoot: "\\\\server\\share\\src" },
        drive: { sourceRoot: "C:libs/one/src" },
      } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
