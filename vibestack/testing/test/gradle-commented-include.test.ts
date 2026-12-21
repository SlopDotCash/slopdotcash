import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("gradle commented include (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers an included module at its remapped projectDir and ignores commented includes", () => {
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
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/*c*/include(":old") /*c*/include(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "settings.gradle.kts"));
      fs.writeFileSync(path.join(root, "settings.gradle"), '/* outer /* inner */ include(":old") */\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "settings.gradle"));
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/* outer /* inner */ include(":old") */\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.mkdirSync(path.join(root, "modules", "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\n// project(":app").projectDir = file("modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("modules/../modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("' + path.join(root, "modules", "app") + '")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = File("modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = File(rootDir, "modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'val note = """\n/* not a comment\n"""\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "settings.gradle.kts"));
      fs.writeFileSync(path.join(root, "settings.gradle"), "def note = '''\n// not a comment\n'''\ninclude(':app')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("a Groovy /*/ opener does not end the comment, and include/projectDir spelled inside strings register nothing", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-string-"));
    try {
      for (const mod of ["ghost", "app", "modules/app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), '/*/ include(":ghost") */\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def note = "include(\':ghost\')"\ndef other = \'\'\'\ninclude(":ghost")\n\'\'\'\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def note = "project(\':app\').projectDir = file(\'modules/app\')"\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
