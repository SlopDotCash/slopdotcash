import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("gradle commented include", () => {
  it("does not discover modules whose include is commented out, including nested Kotlin block comments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-comment-"));
    try {
      for (const mod of ["old", "older", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), '// include(":old")\n/* include(":older") */\ninclude(":app") // the app\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "settings.gradle"));
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/*\ninclude(":old")\n*/\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/* outer /* inner */ include(":old") */\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/* a /* b /* c */ include(":old") */ include(":older") */ include(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
