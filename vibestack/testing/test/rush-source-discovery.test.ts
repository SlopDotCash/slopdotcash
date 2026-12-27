import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

function writeTree(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
  }
}

describe("emulator audit Rush discovery", () => {
  it("discovers projects declared in rush.json, including commented JSON", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-"));
    try {
      writeTree(root, {
        "rush.json": [
          "// Rush monorepo",
          "{",
          '  "projects": [',
          '    { "packageName": "@x/lib", "projectFolder": "libraries/lib" },',
          '    { "packageName": "@x/tool", "projectFolder": "tools/tool" }',
          "  ]",
          "}",
        ].join("\n"),
        "libraries/lib/src/client.ts": 'export const u = "https://api.stripe.com/v1";\n',
        "tools/tool/src/main.ts": "export {};\n",
      });
      const audit = auditExternalServices(root);
      expect(audit.scannedFiles).toBe(2);
      expect(audit.services.map((s) => s.service)).toContain("stripe");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("ignores project folders that escape the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-rush-escape-"));
    try {
      writeTree(root, {
        "rush.json": JSON.stringify({
          projects: [{ packageName: "@x/out", projectFolder: "../outside" }],
        }),
      });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
