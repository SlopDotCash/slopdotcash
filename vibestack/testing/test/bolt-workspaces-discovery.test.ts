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
      }
      fs.mkdirSync(path.join(root, "libs", "three"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "three", "client.ts"), "export const y = 2;\n");
      fs.writeFileSync(path.join(root, "libs", "three", "package.json"), JSON.stringify({ name: "three", main: "client.ts" }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "root", private: true, bolt: { workspaces: ["libs/*", "!libs/skip"] } }));
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, "package.json"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
