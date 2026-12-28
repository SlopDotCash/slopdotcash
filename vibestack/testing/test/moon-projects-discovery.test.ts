import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("moon projects discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers moon projects from .moon/workspace.yml and ignores commented projects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-"));
    try {
      for (const mod of ["one", "two", "ghost"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects:\n  one: 'libs/one'\n  two: 'libs/two'\n  # ghost: 'libs/ghost'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, ".moon"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps quoted hashes in project paths and reads flow-style projects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-flow-"));
    try {
      for (const mod of ["a # b", "#team", "one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects:\n  one: 'libs/a # b' # trailing comment\n  two: 'libs/#team'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: ['libs/one', 'libs/two'] # flow list\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: { one: 'libs/one', two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n- libs/one\n- libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: [\n  'libs/one',\n  'libs/two',\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  [libs/one, libs/two]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  { one: libs/one, two: libs/two }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  [\n    'libs/one',\n    'libs/two',\n  ]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads the combined globs and sources form and ignores globFormat", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-combined-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, "source-path", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "source-path", "src", "client.ts"), "export const x = 2;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: { globs: ['libs/one'], sources: { two: 'libs/two' }, globFormat: 'source-path' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: ['libs/one']\n  sources: { two: 'libs/two' }\n  globFormat: 'source-path'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs:\n    - 'libs/one'\n  sources:\n    two: 'libs/two'\n  globFormat: 'source-path'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: {\n  globs: ['libs/one']\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects: {\n  globs: ['libs/one'],\n  sources: {\n    two: 'libs/two'\n  }\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: {\n  sources: { two: 'libs/two' }\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects:\n  globs:\n    ['libs/one']\n  sources: { two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: ['libs/one']\n  sources:\n    { two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs:\n    [\n      'libs/one',\n    ]\n  sources:\n    {\n      two: 'libs/two',\n    }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a plain apostrophe scalar and a quoted flow key containing a colon", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-apostrophe-"));
    try {
      for (const mod of ["it's", "one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects:\n  one: libs/it's # mine\n  two: libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: { 'a:b': 'libs/one', two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("treats an apostrophe inside a plain scalar as literal, not a quote", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-apostrophe-"));
    try {
      for (const mod of ["it's", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects:\n  one: libs/it's # mine\n  two: libs/two\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: [libs/it's, libs/two]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: { one: libs/it's, two: libs/two }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("splits a flow-map entry at the colon outside a quoted key", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-colon-key-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: { 'a:b': 'libs/one', two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: {\n  'a:b': 'libs/one',\n  two: 'libs/two'\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  'a:b': 'libs/one'\n  two: 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a fake projects block inside a multiline quoted or block scalar and reads anchored flow values", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-scalar-"));
    try {
      for (const mod of ["one", "two", "evil"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, 'description: "example\nprojects:\n  - libs/evil\n"\nprojects:\n  - libs/one\n  - libs/two\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs:\n    - 'libs/one'\n  notes: |\n    two: libs/evil\n  sources:\n    two: 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: &all ['libs/one', 'libs/two']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: &g ['libs/one']\n  sources: &s { two: 'libs/two' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs:\n    - 'libs/o*'\n    - 'libs/t*'\n  sources:\n    out: '../evil'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a project dir symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(outside, "src"), { recursive: true });
      fs.writeFileSync(path.join(outside, "src", "client.ts"), "export const x = 1;\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects:\n  - libs/one\n  - libs/linked\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads multiline flow globs, anchored flow values, and sources/globs project ids", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-flow-"));
    try {
      for (const rel of ["libs/one", "libs/two", "libs/three", "libs/four"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "index.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects:\n  globs: [\n    'libs/one',\n    'libs/two',\n  ]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: { globs: &g ['libs/one'] }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects: { sources: &s { two: 'libs/two' } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects:\n  sources: 'libs/three'\n  globs: 'libs/four'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes an escaped double-quoted project path and refuses an invalid escape", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-escape-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, 'projects:\n  one: "libs/\\u006fne"\n  two: "libs/tw\\x6f"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, 'projects: ["libs/\\U0000006fne", "libs/two"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, 'projects:\n  one: "libs/\\qone"\n  two: "libs/two"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a quoted projects key in both quote spellings", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-quoted-key-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "\"projects\":\n  one: 'libs/one'\n  two: 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "'projects': ['libs/one', 'libs/two']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "\"project\": ['libs/one', 'libs/two']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers projects selected by a moon.yml file glob", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-file-glob-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "libs", "one", "moon.yml"), "{}\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: ['libs/*/moon.yml']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects:\n  globs:\n    - 'libs/*/moon.yml'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects: ['libs/one/moon.yml']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "libs", "two", "moon.yml"), "{}\n");
      fs.writeFileSync(ws, "projects: ['libs/*/moon.yml']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads an anchor-only projects header over an indented mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-anchor-only-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: &p\n  one: 'libs/one'\n  two: 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: &g\n    - 'libs/one'\n    - 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a .moon/workspace.yml symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      const manifest = "projects: ['libs/one']\n";
      fs.writeFileSync(path.join(outside, "workspace.yml"), manifest);
      fs.mkdirSync(path.dirname(path.join(root, ".moon/workspace.yml")), { recursive: true });
      fs.symlinkSync(path.join(outside, "workspace.yml"), path.join(root, ".moon/workspace.yml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, ".moon/workspace.yml"));
      fs.writeFileSync(path.join(root, ".moon/workspace-real.yml"), manifest);
      fs.symlinkSync(path.join(root, ".moon/workspace-real.yml"), path.join(root, ".moon/workspace.yml"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads a BOM-prefixed .moon/workspace.yml", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-bom-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "\uFEFFprojects:\n  one: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a project named globFormat in flow and block sources maps and root-level sources", () => {
    for (const workspace of [
      "projects: { globs: ['libs/control'], sources: { globFormat: 'libs/one' }, globFormat: 'source-path' }\n",
      "projects:\n  globs: ['libs/control']\n  sources:\n    globFormat: 'libs/one'\n  globFormat: 'source-path'\n",
    ]) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "moon-project-id-"));
      try {
        for (const project of ["control", "one"]) {
          const src = path.join(root, "libs", project, "src");
          fs.mkdirSync(src, { recursive: true });
          fs.writeFileSync(path.join(src, "client.ts"), "export const client = 1;\n");
        }
        fs.mkdirSync(path.join(root, ".moon"));
        fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), workspace);
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "moon-root-src-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "nested"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "client.ts"), "export const client = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "nested", "demo.ts"), "export const demo = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"));
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects:\n  one: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps a multiline sources globFormat project and a root-level moon config project", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-sources-root-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      for (const dir of ["libs/control/src", "libs/one/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.ts"), "export const client = 1;\n");
      }
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects:\n  globs: ['libs/control']\n  sources: {\n    globFormat: 'libs/one',\n  }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
    const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-root-config-"));
    try {
      fs.mkdirSync(path.join(root2, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root2, ".moon", "workspace.yml"), "projects: ['moon.yml']\n");
      fs.writeFileSync(path.join(root2, "moon.yml"), "{}\n");
      fs.writeFileSync(path.join(root2, "client.ts"), "export const client = 1;\n");
      expect(auditExternalServices(root2).scannedFiles).toBe(1);
    } finally { fs.rmSync(root2, { recursive: true, force: true }); }
  });
  it("closes a multiline quoted scalar whose continuation contains a hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-multiline-quote-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/src", "client.ts"), "export const client = 1;\n");
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "description: \"first line\n  second # not a comment\"\nprojects: ['libs/one']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers moon projects under an indented root mapping", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-indented-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.mkdirSync(path.join(root, "apps", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "apps", "one", "client.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "  projects:\n    - apps/one\n  other: true\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a nested file-glob project and ignores a root README file pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-makefile-glob-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Makefile"), "all:\n");
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects: ['libs/*/Makefile']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
    const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-root-readme-"));
    try {
      fs.mkdirSync(path.join(root2, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root2, "README.md"), "# root\n");
      fs.writeFileSync(path.join(root2, "client.ts"), "export const client = 1;\n");
      fs.writeFileSync(path.join(root2, ".moon", "workspace.yml"), "projects: ['README.md']\n");
      expect(auditExternalServices(root2).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root2, { recursive: true, force: true });
    }
  });
  it("classifies a file-glob match by its containing directory for ? and [..] patterns, and a root file match must be the Moon config itself", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-file-glob-class-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "unit1", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "unit1", "Makefile"), "all:\n");
      fs.writeFileSync(path.join(root, "libs", "unit1", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects: ['libs/unit?/Makefile']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), "projects: ['libs/unit[12]/Makefile']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
    const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-root-readme-config-"));
    try {
      fs.mkdirSync(path.join(root2, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root2, "README.md"), "# root\n");
      fs.writeFileSync(path.join(root2, "moon.yml"), "{}\n");
      fs.writeFileSync(path.join(root2, "client.ts"), "export const client = 1;\n");
      fs.writeFileSync(path.join(root2, ".moon", "workspace.yml"), "projects: ['README.md']\n");
      expect(auditExternalServices(root2).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root2, ".moon", "workspace.yml"), "projects: ['moon.yml']\n");
      expect(auditExternalServices(root2).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root2, { recursive: true, force: true });
    }
  });
  it("treats block scalars with either indicator order or an anchor as text, not projects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-block-order-"));
    try {
      for (const mod of ["one", "evil"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      for (const header of ["|2-", ">2+", "&note |", "!!str >-"]) {
        fs.writeFileSync(ws, `projects:\n  globs:\n    - "libs/one"\n  notes: ${header}\n    - "libs/evil"\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a projects alias to an anchored list", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-alias-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "shared: &shared\n  - libs/one\n  - libs/two\nprojects: *shared\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "shared: &shared ['libs/one', 'libs/two']\nprojects: *shared\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: *missing\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "shared: &shared\n  - libs/one\n  - libs/two\nprojects:\n  globs: *shared\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "shared: &shared\n  - libs/one\n  - libs/two\nprojects: { globs: *shared }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "shared: &shared\n  - libs/one\n  - libs/two\nprojects:\n  sources: *shared\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "shared: &shared\n  - libs/one\n  - libs/two\nprojects: { sources: *shared }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "shared: &shared\n- libs/one\n- libs/two\nprojects: *shared\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "shared: &shared\n- libs/one\n- libs/two\nprojects: { globs: *shared }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers projects selected by a wildcard in an extensionless file name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-file-wildcard-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/Makefile"), "all:\n");
      fs.writeFileSync(path.join(root, "libs/one/src/client.ts"), "export const client = 1;\n");
      const ws = path.join(root, ".moon/workspace.yml");
      for (const pattern of ["libs/*/Make*", "libs/one/Makefil?", "libs/one/Makefile"]) {
        fs.writeFileSync(ws, `projects: ['${pattern}']\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a fake anchor inside a block scalar and a forward alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-fake-anchor-"));
    try {
      for (const mod of ["one", "evil"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "notes: |\n  defs: &evil ['libs/evil']\nprojects: *evil\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "projects: *later\ndefs: &later ['libs/evil']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "defs: &real ['libs/one']\nprojects: *real\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("subtracts negated project globs and honours a later re-include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-negated-"));
    try {
      for (const mod of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), 'projects:\n  globs: ["libs/*", "!libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), 'projects:\n  globs: ["libs/*", "!libs/skip", "libs/skip"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not register a directory itself from a stray file matched by a bare star segment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-stray-file-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/src/client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs/notes.md"), "notes\n");
      fs.writeFileSync(path.join(root, "libs/client.ts"), "export const y = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon/workspace.yml");
      fs.writeFileSync(ws, "projects: ['libs/*']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "libs/one/moon.yml"), "{}\n");
      fs.writeFileSync(ws, "projects: ['libs/*/moon.yml']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers projects from an anchored sources map referenced by alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-anchored-sources-"));
    try {
      for (const mod of ["app", "lib"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "defs: &srcs { app: libs/app }\nprojects: { sources: *srcs }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "defs: &srcs { app: libs/app, lib: libs/lib }\nprojects:\n  sources: *srcs\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a scalar anchor alias wherever a project pattern is read", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-scalaranchor-"));
    try {
      fs.mkdirSync(path.join(root, "apps", "foo", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "apps", "foo", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "apps", "foo", "src", "extra.ts"), "export const y = 2;\n");
      fs.mkdirSync(path.join(root, "webapp", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "webapp", "src", "client.ts"), "export const z = 3;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "defs: &app apps/foo\nprojects: [*app]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "defs: &app apps/foo\nprojects:\n  - *app\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "defs: &app apps/foo\nprojects: { sources: { foo: *app } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "defs: &app apps/foo\nprojects:\n  sources:\n    foo: *app\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("expands a pure brace-alternation project pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-brace-"));
    try {
      for (const mod of ["web", "api"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"), 'projects: ["libs/{web,api}"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves an alias to a scalar anchor defined inside projects.sources", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-src-anchor-"));
    try {
      for (const mod of ["two", "ghost"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: { sources: { two: &app libs/two, skip: '!libs/two', three: *app } }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects:\n  sources:\n    two: &app libs/two\n    skip: '!libs/two'\n    three: *app\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a quoted hash on a flow continuation line with two entries", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-flowhash-"));
    try {
      for (const mod of ["one", "a # b"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: [\n  'libs/one', 'libs/a # b', # trailing\n]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: [\n    'libs/one', 'libs/a # b', # trailing\n  ]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a project pattern with a parent segment before expansion", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-dotdot-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: ['../slop-moon-outside-xyz/**', 'libs/../libs/one']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "projects: ['libs/one']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read an oversized moon workspace file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, `projects: ['libs/one']\n#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, "projects: ['libs/one']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a scalar alias item inside an anchored list assigned to projects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-anchor-alias-"));
    try {
      for (const dir of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", dir, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", dir, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"),
        "defs:\n  one: &one libs/one\nlist: &all [*one, libs/two]\nprojects: *all\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"),
        "defs:\n  one: &one libs/one\nlist: &all\n  - *one\n  - libs/two\nprojects: *all\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("a nested projects key does not stop anchor collection before the real header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-nested-projects-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"),
        "tool:\n  projects: x\nshared: &libs ['libs/one']\nprojects: *libs\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("parses a many-line flow list near the size cap without rescanning", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-manyline-flow-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const filler = Array.from({ length: 12000 }, (_, i) => `  'libs/filler-${i}',`).join("\n");
      fs.writeFileSync(path.join(root, ".moon", "workspace.yml"),
        `projects: [\n${filler}\n  'libs/one',\n]\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps a brace-expansion glob in a flow list as one pattern", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-flow-brace-"));
    try {
      for (const mod of ["web", "api"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, "projects: [libs/{web,api}]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects:\n  globs: [libs/{web,api}]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(ws, "projects: [libs/{web,api}, libs/web]\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses a brace-expansion project pattern whose alternatives multiply past the cap", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-brace-cap-"));
    try {
      const name = "a".repeat(13);
      fs.mkdirSync(path.join(root, "libs", name, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", name, "src", "client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, `projects: ["libs/${"{a,b}".repeat(13)}"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, `projects: ["libs/${name}"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses an over-budget brace pattern ending in a moon.yml file segment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-brace-file-cap-"));
    try {
      const name = "a".repeat(13);
      fs.mkdirSync(path.join(root, "libs", name, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", name, "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", name, "moon.yml"), "{}\n");
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(ws, `projects: ["libs/${"{a,b}".repeat(13)}/moon.yml"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(ws, `projects: ["libs/${name}/moon.yml"]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a root project selected by moon.yaml and resolves manual sources literally", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-yaml-manual-"));
    try {
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      fs.writeFileSync(path.join(root, "moon.yaml"), "{}\n");
      fs.writeFileSync(path.join(root, "client.ts"), "export const client = 1;\n");
      fs.writeFileSync(ws, "projects: ['moon.yaml']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(ws, "projects: ['README.md']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      for (const dir of ["libs/ui[2]/src", "libs/ui2/src"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.ts"), "export const client = 1;\n");
      }
      fs.writeFileSync(path.join(root, "libs/ui2/src/extra.ts"), "export const extra = 1;\n");
      for (const workspace of [
        "projects:\n  ui: 'libs/ui[2]'\n",
        "projects:\n  globs: []\n  sources:\n    ui: 'libs/ui[2]'\n",
        "projects: { globs: [], sources: { ui: 'libs/ui[2]' } }\n",
        "projects: { ui: 'libs/ui[2]' }\n",
        "projects:\n  globs: 'libs/ui[2]'\n",
        "projects: { globs: 'libs/ui[2]' }\n",
      ]) {
        fs.writeFileSync(ws, workspace);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("scans a manual project named globFormat in a plain map, block and flow", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-globformat-manual-"));
    try {
      for (const project of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", project, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", project, "src", "client.ts"), "export const x = 1;\n");
      }
      fs.mkdirSync(path.join(root, ".moon"), { recursive: true });
      const ws = path.join(root, ".moon", "workspace.yml");
      for (const workspace of [
        "projects:\n  globFormat: libs/one\n  two: libs/two\n",
        "projects: { globFormat: libs/one, two: libs/two }\n",
        "projects:\n  two: libs/two\n  globFormat: libs/one\n",
        "projects:\n  globFormat: |-\n    libs/one\n  two: libs/two\n",
        "projects:\n  globFormat: >-\n    libs/one\n  two: libs/two\n",
        "projects:\n  globs: ['libs/two']\n  sources:\n    globFormat: |-\n      libs/one\n",
      ]) {
        fs.writeFileSync(ws, workspace);
        expect(auditExternalServices(root).scannedFiles).toBe(2);
      }
      fs.writeFileSync(ws, "projects:\n  globFormat: |-\n    libs/one\n  globs: ['libs/two']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers the same Moon projects when a project map is supplied by YAML alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-map-alias-"));
    try {
      fs.mkdirSync(path.join(root, "libs/app/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/app/src/client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"));
      const config = path.join(root, ".moon/workspace.yml");
      fs.writeFileSync(config, "defs: &apps { app: libs/app }\nprojects: { app: libs/app }\n");
      const inline = auditExternalServices(root).scannedFiles;
      fs.writeFileSync(config, "defs: &apps { app: libs/app }\nprojects: *apps\n");
      const alias = auditExternalServices(root).scannedFiles;
      expect({ inline, alias }).toEqual({ inline: 1, alias: 1 });
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a manual Moon project whose path uses a YAML block scalar", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-moon-block-path-"));
    try {
      fs.mkdirSync(path.join(root, "libs/app/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/app/src/client.ts"), "export const x = 1;\n");
      fs.mkdirSync(path.join(root, ".moon"));
      const config = path.join(root, ".moon/workspace.yml");
      const scan = (value: string) => {
        fs.writeFileSync(config, `projects:\n  app: ${value}\n`);
        return auditExternalServices(root).scannedFiles;
      };
      expect({ plain: scan("libs/app"), literal: scan("|-\n    libs/app"), folded: scan(">-\n    libs/app") })
        .toEqual({ plain: 1, literal: 1, folded: 1 });
      fs.writeFileSync(config, "projects:\n  sources:\n    app: |-\n      libs/app\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
