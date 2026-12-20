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
});
