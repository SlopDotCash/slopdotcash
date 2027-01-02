import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("deno workspace discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers deno.json workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-ws-"));
    try {
      for (const member of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/one", "./libs/two"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/one", "./libs/../libs/two", path.join(root, "libs", "two")] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers deno.jsonc workspace members with comments and trailing commas", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-jsonc-"));
    try {
      for (const member of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{\n  // the workspace members\n  "name": "root,]",\n  "workspace": [\n    "./libs/one", /* first */\n    "./libs/two", // last\n  ],\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{\n  "name": "root",\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands glob workspace members without inventing ! exclusions", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-ws-glob-"));
    try {
      for (const member of ["packages/one", "packages/two", "packages/skip", "packages/group/three"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/*"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/**"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(4);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("lets deno.json take precedence over deno.jsonc and keeps a literal ! member", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-shadow-"));
    try {
      for (const member of ["libs/one", "!odd"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{ "workspace": ["./libs/one", "./!odd"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "deno.json"), "{not json");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a workspace member symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(outside, "mod.ts"), "export {};\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/one", "./libs/linked"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("does not fall through to deno.jsonc when every deno.json workspace entry is invalid or missing, and the global realpath guard intentionally refuses an outside src symlink with no deno config", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-fallthrough-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./missing", "../outside", 42] }));
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{ "workspace": ["./libs/one"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(outside, "mod.ts"), "export {};\n");
      fs.symlinkSync(outside, path.join(root, "src"), "dir");
      fs.rmSync(path.join(root, "deno.json"));
      fs.rmSync(path.join(root, "deno.jsonc"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers workspace members from a deno.json saved with a UTF-8 BOM", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-bom-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "deno.json"), "\uFEFF" + JSON.stringify({ workspace: ["./libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"), "\uFEFF" + JSON.stringify({ name: "root" }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a deno.json or deno.jsonc symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(outside, "deno.json"), JSON.stringify({ workspace: ["./libs/one"] }));
      fs.symlinkSync(path.join(outside, "deno.json"), path.join(root, "deno.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "deno.json"));
      fs.writeFileSync(path.join(root, "deno-workspace-config.json"), JSON.stringify({ workspace: ["./libs/one"] }));
      fs.symlinkSync(path.join(root, "deno-workspace-config.json"), path.join(root, "deno.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "deno.json"));
      fs.writeFileSync(path.join(outside, "deno.jsonc"), JSON.stringify({ workspace: ["./libs/one"] }));
      fs.symlinkSync(path.join(outside, "deno.jsonc"), path.join(root, "deno.jsonc"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("discovers a root member and recurses into nested member workspaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-nested-"));
    try {
      for (const member of ["libs/one", "libs/one/inner", "examples/demo"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs/one/deno.json"), JSON.stringify({ workspace: ["./inner"] }));
      fs.writeFileSync(path.join(root, "libs/one/inner/deno.json"), JSON.stringify({ name: "inner" }));
      fs.writeFileSync(path.join(root, "examples/demo/deno.json"), JSON.stringify({ name: "demo" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: [".", "./libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("expands brace workspace members through the same manifest filter as star members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-brace-"));
    try {
      for (const member of ["packages/a", "packages/b", "packages/c"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "packages", "a", "deno.json"), JSON.stringify({ name: "a" }));
      fs.writeFileSync(path.join(root, "packages", "b", "package.json"), JSON.stringify({ name: "b" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/{a,b,c}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      expect(auditExternalServices(`${root}/`).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("pins that the first config yielding a valid member wins over deno.jsonc", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-first-wins-"));
    try {
      for (const member of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/one"] }));
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{ "workspace": ["./libs/one", "./libs/two"] }\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("counts a member reached through a symlinked alias only once", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-alias-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs/one/deno.json"), JSON.stringify({ name: "one" }));
      fs.symlinkSync(path.join(root, "libs/one"), path.join(root, "libs/linked"), "dir");
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./libs/one", "./libs/linked"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("re-explores a member first reached deep when it is also a direct member", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-deepseen-"));
    try {
      for (const dir of ["a", "b", "c", "x", "y", "z"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      const ws = (dir: string, members: string[]) =>
        fs.writeFileSync(path.join(root, dir, "deno.json"), JSON.stringify({ workspace: members }));
      ws("a", ["./b"]); ws("b", ["./c"]); ws("c", ["./x"]); ws("x", ["./y"]); ws("y", ["./z"]);
      fs.writeFileSync(path.join(root, "z", "deno.json"), "{}");
      fs.symlinkSync("../b", path.join(root, "a", "b"));
      fs.symlinkSync("../c", path.join(root, "b", "c"));
      fs.symlinkSync("../x", path.join(root, "c", "x"));
      fs.symlinkSync("../y", path.join(root, "x", "y"));
      fs.symlinkSync("../z", path.join(root, "y", "z"));
      fs.writeFileSync(path.join(root, "y", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "z", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./a", "./a/b/c/x"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./a/b/c/x", "./a"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps a declared member when an ignored alias names the same dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-alias-ignore-"));
    try {
      fs.mkdirSync(path.join(root, "libs/real"), { recursive: true });
      fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/real/mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs/real/deno.json"), JSON.stringify({ name: "@example/real", version: "1.0.0", exports: "./mod.ts" }));
      fs.symlinkSync("real", path.join(root, "libs/alias"), "dir");
      fs.writeFileSync(path.join(root, "emulators/manifest.json"), JSON.stringify({ version: 1, entries: [], ignoreDirs: ["libs/alias"] }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/real"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/real", "./libs/alias"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a literal workspace member whose directory name contains a brace", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-literal-brace-"));
    try {
      fs.mkdirSync(path.join(root, "packages/{legacy,other}"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages/{legacy,other}/mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages/{legacy,other}/deno.json"), JSON.stringify({ name: "legacy" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/{legacy,other}"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers deno workspace members declared in the object form", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-object-"));
    try {
      for (const member of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: { members: ["./libs/one", "./libs/two"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "deno.json"));
      fs.writeFileSync(path.join(root, "deno.jsonc"),
        '{\n  "workspace": { "members": ["./libs/one",], },\n}\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.jsonc"),
        JSON.stringify({ workspace: { members: "libs/one" } }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("counts a source once when pnpm discovers the real package and Deno declares its alias", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-pnpm-overlap-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "real", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "real", "src", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "real", "package.json"), '{"name":"real"}');
      fs.writeFileSync(path.join(root, "libs", "real", "deno.json"), "{}");
      fs.symlinkSync("real", path.join(root, "libs", "alias"), "dir");
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages:\n  - "libs/real"\n');
      fs.writeFileSync(path.join(root, "deno.json"), '{"workspace":["./libs/real","./libs/alias"]}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("honours ! exclusion entries in declaration order, literal and glob", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-exclude-"));
    try {
      for (const member of ["packages/one", "packages/internal", "packages/two/fixtures", "packages/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/*", "!packages/internal"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/**", "!packages/*/fixtures", "./packages/two/fixtures"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(4);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps a ! exclusion when a nested workspace re-declares the excluded dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-nested-exclude-"));
    try {
      for (const member of ["packages/one", "packages/two", "packages/two/fixtures"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
      }
      fs.writeFileSync(path.join(root, "packages/one/deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "packages/two/deno.json"), JSON.stringify({ workspace: ["./fixtures"] }));
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/*", "!packages/two/fixtures"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./packages/*", "!packages/two/fixtures", "./packages/two/fixtures"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("re-includes a descendant of an excluded workspace directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-reinclude-"));
    try {
      for (const member of ["packages/one", "packages/two"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/*", "!packages", "./packages/two"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/*", "!packages"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not parse an oversized deno.json for workspace members", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./libs/one"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "deno.json"),
        JSON.stringify({ workspace: ["./libs/one"], pad: "x".repeat(1048576) }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds brace expansion work in workspace members instead of hanging", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-brace-work-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      const huge = "packages/" + "{a0,a1,a2,a3,a4,a5,a6,a7,a8,a9}".repeat(5);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: [huge, "./libs/one"] }));
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(5000);
      for (const pat of ["**/**/**/**/**/**/**/**", "packages/**/**", "packages/**{,}/**"]) {
        fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: [pat, "./libs/one"] }));
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("declines repeating extglob workspace members instead of backtracking", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-extglob-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs", "one", "deno.json"), JSON.stringify({ name: "one" }));
      const longName = "a".repeat(60) + "b";
      fs.mkdirSync(path.join(root, "packages", longName), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", longName, "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", longName, "deno.json"), JSON.stringify({ name: "long" }));
      for (const pat of ["packages/+(a|aa)", "packages/*+(a|aa)", "packages/*(a|aa)"]) {
        fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: [pat, "./libs/one"] }));
        const started = Date.now();
        expect(auditExternalServices(root).scannedFiles).toBe(1);
        expect(Date.now() - started).toBeLessThan(5000);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps the exclusion when every glob member is excluded", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-all-excluded-"));
    try {
      fs.mkdirSync(path.join(root, "packages", "secret", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "packages", "secret", "src", "mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "packages", "secret", "deno.json"), JSON.stringify({ name: "secret" }));
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/*", "!packages/secret"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers members from a CR-only deno.jsonc with a line comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-cr-only-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/mod.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "libs/one/deno.json"), JSON.stringify({ name: "one" }));
      fs.writeFileSync(path.join(root, "deno.jsonc"), '{\r// workspace\r"workspace": ["./libs/one",]\r}');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
