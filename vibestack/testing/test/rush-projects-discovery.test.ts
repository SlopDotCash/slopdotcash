import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("rush projects discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Rush projects from projectFolder entries in a commented rush.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-"));
    try {
      for (const pkg of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", pkg, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "src", "index.ts"), "export const value = 1;\n");
      }
      fs.writeFileSync(path.join(root, "rush.json"), "{\n  // Rush allows comments in rush.json\n  \"projects\": [\n    { \"packageName\": \"one\", \"projectFolder\": \"libs/one\" },\n    { \"packageName\": \"two\", \"projectFolder\": \"libs/two\" }\n  ]\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a Rush project at the repo root declared with projectFolder '.'", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-root-"));
    const root = path.join(base, "repo");
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src", "index.ts"), "export const value = 1;\n");
      // A sibling src the ".." entry below must never reach.
      fs.mkdirSync(path.join(base, "src"), { recursive: true });
      fs.writeFileSync(path.join(base, "src", "outside.ts"), "export const outside = 1;\n");
      // Foundry redirects the plain root-src candidate to contracts/, so
      // only the Rush declaration can discover the root src here.
      fs.writeFileSync(path.join(root, "foundry.toml"), '[profile.default]\nsrc = "contracts"\n');
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root", projectFolder: "." },
        { packageName: "root-again", projectFolder: "./" },
        { packageName: "escape", projectFolder: ".." },
        { packageName: "absolute", projectFolder: "/elsewhere" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "rush.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      // Without Foundry the root src is also a plain candidate; the Rush
      // root entries must dedupe with it instead of scanning it twice.
      fs.rmSync(path.join(root, "foundry.toml"));
      fs.writeFileSync(path.join(root, "rush.json"), JSON.stringify({ projects: [
        { packageName: "root", projectFolder: "." },
        { packageName: "root-again", projectFolder: "./" },
      ] }));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
