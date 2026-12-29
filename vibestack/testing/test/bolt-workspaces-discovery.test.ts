import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("bolt workspaces discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Bolt workspaces and honours negated workspace patterns", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-"));
    try {
      for (const mod of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "libs", "three"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "three", "client.ts"), "export const y = 2;\n");
      fs.writeFileSync(path.join(root, "libs", "three", "package.json"), JSON.stringify({ name: "three", main: "client.ts" }));
      fs.writeFileSync(path.join(root, "libs", "skip", "src", "extra.ts"), "export const z = 3;\n");
      const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-outside-"));
      try {
        fs.mkdirSync(path.join(outside, "evil", "src"), { recursive: true });
        fs.writeFileSync(path.join(outside, "evil", "src", "client.ts"), "export const e = 4;\n");
        const escape = `../${path.basename(outside)}/*`;
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*", "!libs/skip", "!", escape, `!${escape}`] } }));
        expect(auditExternalServices(root).scannedFiles).toBe(3);
      } finally {
        fs.rmSync(outside, { recursive: true, force: true });
      }
      fs.rmSync(path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans only Bolt packages, and a negated root-level file stays excluded through an alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-membership-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "core", "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "manuals", "src"), { recursive: true });
      fs.mkdirSync(path.join(root, "libs", "broken", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "core", "package.json"), JSON.stringify({ name: "core", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "libs", "core", "src", "index.ts"), "export const core = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "manuals", "src", "snippet.ts"), 'import Stripe from "stripe";\n');
      fs.writeFileSync(path.join(root, "libs", "broken", "package.json"), "{not json");
      fs.writeFileSync(path.join(root, "libs", "broken", "src", "index.ts"), "export const broken = 1;\n");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root)).toMatchObject({ scannedFiles: 1, ok: true, uncovered: [] });
      fs.mkdirSync(path.join(root, "libs", "skip"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "skip", "package.json"), JSON.stringify({ name: "skip", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "libs", "skip", "client.ts"), "export const skip = 1;\n");
      fs.symlinkSync(path.join(root, "libs", "skip"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["!libs/skip", "libs/linked"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("honours a respelled exclusion with interior dot and doubled slashes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-respelled-"));
    try {
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*", "!libs/./skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs//*", "!libs//skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/./one", "libs/one"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("lets a later positive pattern re-include a negated dir, and rejects escapes and outside symlinks", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-ordered-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-outside-"));
    try {
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(outside, "src"), { recursive: true });
      fs.writeFileSync(path.join(outside, "src", "index.ts"), "export const value = 1;\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      const write = (workspaces: string[]): void =>
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces } }));
      write(["libs/*", "!libs/skip", "libs/skip"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      write(["libs/*", "!libs/skip"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      write(["libs/../../x", "libs/one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not scan a negated package through an in-root symlink alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-alias-"));
    try {
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.symlinkSync(path.join(root, "libs", "skip"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a package whose src itself is a symlink escaping the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-src-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-src-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.mkdirSync(path.join(root, "libs", "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "evil", "package.json"), JSON.stringify({ name: "evil", version: "1.0.0" }));
      fs.writeFileSync(path.join(outside, "index.ts"), "export const value = 2;\n");
      fs.symlinkSync(outside, path.join(root, "libs", "evil", "src"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a root Bolt workspace declared as dot", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-root-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "client.ts"), "export const y = 2;\n");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["."] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["./"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads bolt workspaces from a package.json saved with a UTF-8 BOM", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-bom-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), "\uFEFF" + JSON.stringify({ name: "root", bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a negated package through a src symlink alias inside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-src-alias-"));
    try {
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "libs", "evil"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "evil", "package.json"), JSON.stringify({ name: "evil", version: "1.0.0" }));
      fs.symlinkSync(path.join(root, "libs", "skip", "src"), path.join(root, "libs", "evil", "src"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a negated root pattern removes only the root workspace, not every package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-root-neg-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: [".", "libs/*", "!."] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses absolute patterns and does not re-include a negated package through the root workspace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-absolute-root-"));
    try {
      for (const mod of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["/libs/*", "//libs/*", "!/libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "index.ts"), "export const rootValue = 1;\n");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: [".", "libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins negation order, brace exclusions, a sibling src symlink, and root plus negated nested", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-order-brace-"));
    try {
      for (const pkg of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.mkdirSync(path.join(root, "libs", "skip", "nested", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "skip", "nested", "src", "index.ts"), "export const value = 2;\n");
      fs.mkdirSync(path.join(root, "shared", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "src", "index.ts"), "export const value = 3;\n");
      fs.mkdirSync(path.join(root, "libs", "sibling"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "sibling", "package.json"), JSON.stringify({ name: "sibling", version: "1.0.0" }));
      fs.symlinkSync(path.join(root, "shared", "src"), path.join(root, "libs", "sibling", "src"), "dir");
      const write = (workspaces: string[]): void =>
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces } }));
      write(["!libs/skip", "libs/*"]);
      expect(auditExternalServices(root).scannedFiles).toBe(4);
      write(["libs/*", "!libs/{skip,two}"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      write(["libs/sibling"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "sibling"), { recursive: true, force: true });
      fs.rmSync(path.join(root, "shared"), { recursive: true, force: true });
      fs.writeFileSync(path.join(root, "index.ts"), "export const rootValue = 1;\n");
      write([".", "libs/*", "!libs/skip"]);
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      write(["libs\\one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("re-includes a negated package reached again through a symlink alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-reinclude-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "skip", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "skip", "package.json"), JSON.stringify({ name: "skip", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "libs", "skip", "src", "index.ts"), "export const skip = 1;\n");
      fs.symlinkSync(path.join(root, "libs", "skip"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ bolt: { workspaces: ["libs/*", "!libs/skip", "libs/linked"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("re-includes a descendant named after an ancestor negation, keeping siblings excluded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-ancestor-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
        fs.writeFileSync(path.join(root, "libs", mod, "src", "index.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["!libs", "libs/one"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps files directly under a negated ancestor excluded when a descendant and the root are re-included", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-ancestor-file-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
        fs.writeFileSync(path.join(root, "libs", mod, "src", "index.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "libs", "direct.ts"), "export const direct = 1;\n");
      fs.symlinkSync(path.join(root, "libs", "two"), path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["!libs", "libs/one", "."] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a root or package manifest symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.writeFileSync(path.join(outside, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      fs.symlinkSync(path.join(outside, "package.json"), path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "package.json"));
      fs.writeFileSync(path.join(root, "workspace-config.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      fs.symlinkSync(path.join(root, "workspace-config.json"), path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "one", "package.json"));
      fs.writeFileSync(path.join(outside, "one.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.symlinkSync(path.join(outside, "one.json"), path.join(root, "libs", "one", "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("keeps a standalone example outside the Bolt root workspace audit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "bolt-root-members-"));
    try {
      const files: Record<string, string> = {
        "package.json": JSON.stringify({ name: "root", main: "index.ts", files: ["index.ts"], bolt: { workspaces: [".", "libs/*"] } }),
        "index.ts": "export const root = 1;\n",
        "libs/core/package.json": JSON.stringify({ name: "core", main: "src/index.ts" }),
        "libs/core/src/index.ts": "export const core = 1;\n",
        "examples/demo/package.json": JSON.stringify({ name: "standalone-demo", private: true }),
        "examples/demo/client.ts": 'import Stripe from "stripe";\nexport { Stripe };\n',
      };
      for (const [file, content] of Object.entries(files)) {
        const full = path.join(root, file);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content);
      }
      expect(auditExternalServices(root)).toMatchObject({ ok: true, uncovered: [], scannedFiles: 2 });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("audits a root source symlinked to an in-root file, but not one escaping the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-root-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-root-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "shared"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "real.ts"), "export const real = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      fs.symlinkSync(path.join(root, "shared", "real.ts"), path.join(root, "libs", "one", "index.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "one", "index.ts"));
      fs.writeFileSync(path.join(outside, "evil.ts"), "export const evil = 1;\n");
      fs.symlinkSync(path.join(outside, "evil.ts"), path.join(root, "libs", "one", "index.ts"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("audits a root-source package once when a symlink alias declares it again", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-direct-alias-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "foo"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "foo", "package.json"), JSON.stringify({ name: "foo", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "packages", "foo", "index.ts"), "export const foo = 1;\n");
      fs.symlinkSync(path.join(root, "packages", "foo"), path.join(root, "packages", "alias"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["packages/foo", "packages/alias"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("a later positive ancestor pattern keeps an earlier-negated descendant excluded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-ancestor-"));
    try {
      for (const rel of ["src", "libs/skip/src", "libs/keep/src"]) {
        fs.mkdirSync(path.join(root, rel), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "keep", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "skip", "src", "index.ts"), 'import Stripe from "stripe";\n');
      fs.writeFileSync(path.join(root, "libs", "skip", "package.json"), JSON.stringify({ name: "skip", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["!libs/skip", "."] } }));
      const audit = auditExternalServices(root);
      expect(audit.uncovered).toEqual([]);
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["!libs/skip", ".", "libs/skip"] } }));
      expect(auditExternalServices(root).uncovered.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("pins extglob workspace patterns as patterns, not literal directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-extglob-"));
    try {
      for (const mod of ["one", "two", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/@(one|two)"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not reach a negated package through a src symlink to its ancestor", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-ancestor-"));
    try {
      for (const pkg of ["one", "skip", "evil"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"), JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      for (const pkg of ["one", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.symlinkSync(path.join(root, "libs"), path.join(root, "libs", "evil", "src"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a direct file symlinked into a negated package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-direct-link-"));
    try {
      for (const pkg of ["evil", "skip"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "package.json"),
          JSON.stringify({ name: pkg, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "libs/skip/client.ts"), "export const value = 1;\n");
      fs.symlinkSync(path.join(root, "libs/skip/client.ts"), path.join(root, "libs/evil/client.ts"));
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "libs/evil/client.ts"));
      fs.writeFileSync(path.join(root, "libs/evil/client.ts"), "export const value = 2;\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not scan a root file symlinked into a root-level negated package", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-root-link-"));
    try {
      fs.mkdirSync(path.join(root, "skip"), { recursive: true });
      fs.writeFileSync(path.join(root, "skip/package.json"),
        JSON.stringify({ name: "skip", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "skip/client.ts"), "export const value = 1;\n");
      fs.symlinkSync(path.join(root, "skip/client.ts"), path.join(root, "link.ts"));
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", private: true, bolt: { workspaces: [".", "!skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("re-includes a package under an alias-spelled negation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-aliasneg-"));
    try {
      for (const mod of ["bar", "baz"]) {
        fs.mkdirSync(path.join(root, "packages", "foo", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "packages", "foo", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "packages", "foo", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "packages", "foo", "package.json"), JSON.stringify({ name: "foo", version: "1.0.0" }));
      fs.symlinkSync(path.join("packages", "foo"), path.join(root, "alias"));
      const manifest = (workspaces: string[]) =>
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces } }));
      manifest(["packages/*", "!alias", "packages/foo/bar"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      manifest(["packages/*", "!packages/foo", "packages/foo/bar"]);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("prunes a negated descendant at walk level and bounds brace expansion", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-1834-"));
    try {
      fs.mkdirSync(path.join(root, "libs/foo/src/nested"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/foo/src/index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "libs/foo/src/nested/deep.ts"), "export const deep = 1;\n");
      fs.writeFileSync(path.join(root, "libs/foo/package.json"), JSON.stringify({ name: "foo" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", bolt: { workspaces: ["libs/*", "!libs/foo/src/nested"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "libs/aaaaaaaaaaaa/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/aaaaaaaaaaaa/src/index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "libs/aaaaaaaaaaaa/package.json"), JSON.stringify({ name: "many" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", bolt: { workspaces: ["libs/" + "{a,b}".repeat(12)] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not parse an oversized package.json for bolt workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", bolt: { workspaces: ["libs/*"] }, pad: "x".repeat(1048576) }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not recurse without bound through a self-referential symlink in a negated ancestor", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-loop-"));
    try {
      for (const mod of ["app", "other"]) {
        fs.mkdirSync(path.join(root, "p", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "p", mod, "src", "index.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "p", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      for (let i = 0; i < 300; i++) fs.mkdirSync(path.join(root, "p", `sibling-${i}`), { recursive: true });
      fs.symlinkSync(path.join(root, "p"), path.join(root, "p", "l"), "dir");
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["p/*", "!p", "p/app"] } }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds total brace expansion work, not just the brace count", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-brace-work-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one" }));
      const huge = "packages/" + "{a0,a1,a2,a3,a4,a5,a6,a7,a8,a9}".repeat(5);
      fs.writeFileSync(path.join(root, "package.json"),
        JSON.stringify({ name: "root", bolt: { workspaces: [huge, "libs/one"] } }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses an unbounded globstar workspace pattern instead of enumerating the tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      for (const pat of ["**/*", "libs/**", "**", "**{,}/*", "{**/,libs/}one", "libs/**{,}"]) {
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: [pat] } }));
        expect(auditExternalServices(root).scannedFiles).toBe(0);
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("fails closed on a refused negated globstar pattern instead of keeping the excluded tree", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-neg-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "libs", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      for (const workspaces of [["libs/*", "!libs/**"], ["libs/*", "!**"]]) {
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces } }));
        expect(auditExternalServices(root).scannedFiles).toBe(0);
      }
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("still expands a globstar pnpm workspace pattern outside Bolt", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-pnpm-globstar-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "one", "src", "client.ts"), "export const x = 1;\n");
      fs.writeFileSync(path.join(root, "packages", "one", "package.json"), JSON.stringify({ name: "one", version: "1.0.0" }));
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/**"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not cap a non-Bolt pnpm workspace pattern at 4096 directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-pnpm-cap-"));
    try {
      for (let i = 0; i < 4097; i++) {
        const dir = path.join(root, "packages", `p${String(i).padStart(4, "0")}`, "src");
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "packages", `p${String(i).padStart(4, "0")}`, "package.json"), JSON.stringify({ name: `p${i}`, version: "1.0.0" }));
      }
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(4097);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("refuses repeating extglob Bolt patterns instead of backtracking in the globber", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-bolt-repeating-extglob-"));
    try {
      const longName = "a".repeat(60) + "b";
      for (const mod of ["one", longName]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "client.ts"), "export const x = 1;\n");
        fs.writeFileSync(path.join(root, "libs", mod, "package.json"), JSON.stringify({ name: mod, version: "1.0.0" }));
      }
      for (const pat of ["libs/+(a|aa)c", "libs/*(a|aa)c"]) {
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: [pat, "libs/one"] } }));
        const started = Date.now();
        expect(auditExternalServices(root).scannedFiles).toBe(1);
        expect(Date.now() - started).toBeLessThan(5000);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
