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
  it("expands glob workspace members and honours ! exclusions", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-deno-ws-glob-"));
    try {
      for (const member of ["packages/one", "packages/two", "packages/skip", "packages/group/three"]) {
        fs.mkdirSync(path.join(root, member), { recursive: true });
        fs.writeFileSync(path.join(root, member, "mod.ts"), "export {};\n");
        fs.writeFileSync(path.join(root, member, "deno.json"), JSON.stringify({ name: member }));
      }
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/*", "!./packages/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "deno.json"), JSON.stringify({ workspace: ["./packages/**", "!./packages/skip"] }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
