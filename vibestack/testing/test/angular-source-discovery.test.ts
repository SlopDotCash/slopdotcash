import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("emulator audit Angular discovery", () => {
  it("discovers sourceRoot and root/src projects declared in angular.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-angular-"));
    try {
      const write = (rel: string, content: string): void => {
        const target = path.join(root, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, "utf8");
      };
      write("angular.json", JSON.stringify({
        projects: {
          web: { root: "projects/web", sourceRoot: "projects/web/source" },
          lib: { root: "projects/lib" },
        },
      }));
      write("projects/web/source/main.ts", 'export const u = "https://api.stripe.com/v1";\n');
      write("projects/lib/src/lib.ts", "export {};\n");
      const audit = auditExternalServices(root);
      expect(audit.scannedFiles).toBe(2);
      expect(audit.services.map((s) => s.service)).toContain("stripe");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not scan a sourceRoot symlinked outside the project root, and tolerates a BOM", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-angular-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-angular-out-"));
    try {
      fs.writeFileSync(path.join(outside, "evil.ts"), 'export const u = "https://api.stripe.com/v1";\n');
      fs.mkdirSync(path.join(root, "projects/web"), { recursive: true });
      fs.symlinkSync(outside, path.join(root, "projects/web/source"), "dir");
      fs.mkdirSync(path.join(root, "projects/lib/src"), { recursive: true });
      fs.writeFileSync(path.join(root, "projects/lib/src/lib.ts"), "export {};\n");
      fs.writeFileSync(path.join(root, "angular.json"), "\uFEFF" + JSON.stringify({
        projects: {
          web: { root: "projects/web", sourceRoot: "projects/web/source" },
          lib: { root: "projects/lib" },
        },
      }));
      const audit = auditExternalServices(root);
      expect(audit.scannedFiles).toBe(1);
      expect(audit.services.map((s) => s.service)).not.toContain("stripe");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
