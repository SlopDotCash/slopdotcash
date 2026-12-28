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
      fs.writeFileSync(path.join(root, "settings.gradle"), '/*/ include(":old") */ include(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "settings.gradle"));
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), '/*/ include(":old") */ include(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("registers no module from a decoy include inside a string literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-decoy-"));
    try {
      for (const rel of ["app", "ghost", "phantom"]) {
        fs.mkdirSync(path.join(root, rel, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "main", "index.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), 'include(":app")\ndef note = "include(\':ghost\')"\ndef other = \'\'\'include(":phantom")\'\'\'\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nval note = "include(":ghost")"\n');
      fs.rmSync(path.join(root, "settings.gradle"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("registers no module from a word-form decoy include inside a string literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-word-decoy-"));
    try {
      for (const rel of ["app", "ghost", "phantom"]) {
        fs.mkdirSync(path.join(root, rel, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "main", "index.ts"), "export const x = 1;\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), 'include(":app")\ndef note = "include the \':ghost\' module"\ndef other = "includes (\':phantom\')"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a projectDir remap written with layout.projectDirectory.dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-layout-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(root, "libs", "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "libs", "app", "src", "main", "Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = layout.projectDirectory.dir("libs/app").asFile\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = layout.projectDirectory.dir("libs/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a projectDir remap written with rootDir interpolation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-rootdir-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(root, "modules", "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("$rootDir/modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("${rootDir}/modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\nproject(":app").projectDir = file("$otherDir/modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps a projectDir path containing include and survives char literals", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-char-"));
    try {
      fs.mkdirSync(path.join(root, "include app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "include app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), "val slash = '/'\nval quote = '\"'\ninclude(\":app\")\nproject(\":app\").projectDir = file(\"include app\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a Groovy slashy string as a comment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-slashy-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), "def pattern = /a\\/\\*b/\ninclude(\":app\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), "def pattern = /a\\/\\/b/\ninclude(\":app\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), "def p = ~/a\\/\\*b/\ninclude(\":app\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), "def q = { return $/a/*b/$ }\ninclude(\":app\")\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a module whose name starts with the word include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-include-name-"));
    try {
      fs.mkdirSync(path.join(root, "include app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "include app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include("include app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores an include inside a nested string in a GString interpolation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-gstring-"));
    try {
      for (const mod of ["ghost", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def note = "${"include(\':ghost\')"}"\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def url = "http://${host}/x" // the host\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def label = "app ${name} // not a comment"\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not register composite builds or flat includes as subprojects", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-build-"));
    try {
      for (const mod of ["app", "build-logic", "flat"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'includeBuild("build-logic")\nincludeFlat("flat")\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'includeBuild("build-logic")\ninclude ":app"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads an include after an escaped triple quote in a Groovy GString", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-gstring-escape-"));
    try {
      for (const mod of ["old", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), 'def note = """a\\"""b"""\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), "def note = " + "'".repeat(3) + "a\\" + "'".repeat(3) + "b" + "'".repeat(3) + "\ninclude(':app')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("scans a module remapped to the repository root projectDir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-root-remap-"));
    try {
      fs.mkdirSync(path.join(root, "src/main"), { recursive: true });
      fs.writeFileSync(path.join(root, "src/main/Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(root, "app/src/main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app/src/main/Main.kt"), "class App\n");
      fs.writeFileSync(path.join(root, "app/src/main/Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle"),
        'include(":app")\nproject(":app").projectDir = file(".")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"),
        'include(":app")\nproject(":app").projectDir = file("./")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads only the settings file Gradle evaluates when both exist", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-bothsettings-"));
    try {
      for (const dir of ["app", "modules/app", "ghost"]) {
        fs.mkdirSync(path.join(root, dir, "src/main"), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "src/main/Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "modules/app/src/main/Extra.kt"), "class Extra\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\n');
      fs.writeFileSync(path.join(root, "settings.gradle"), 'include(":app", ":ghost")\nproject(":app").projectDir = file("modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a slashy string after a binary operator or case as a string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-slashyop-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      const settings = path.join(root, "settings.gradle");
      fs.writeFileSync(settings, 'def note = prefix + /a/*b/\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'def note = prefix + $/a/*b/$\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'switch (x) { case /a/*b/: break }\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'def ratio = total / count / 2\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a slashy string after assert without swallowing the include", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-assert-"));
    try {
      fs.mkdirSync(path.join(root, "app/src/main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app/src/main/Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), 'assert /a/*b/ == "a/*b"\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ignores a decoy include spelling inside a file() path-argument string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-decoy-"));
    try {
      for (const mod of ["app", "ghost"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"),
        'def x = file("include(\':ghost\')")\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"),
        'def y = dir("projectDir = file(\'ghost\')")\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers a module included with a Groovy slashy string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-slashy-"));
    try {
      for (const mod of ["lib", "app", "evil"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), "def note = /include(':evil')/\ninclude(/:lib/)\ninclude(':app', /:lib/)\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle"), "include /:lib/\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps later modules when an included name contains a closing paren", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-paren-"));
    try {
      for (const mod of ["lib", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"),
        "include(':we)ird', ':lib', ':app')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read an oversized settings file or recurse without bound on nested interpolation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-bounds-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"),
        `include(":app")\n//${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      const nested = '"${'.repeat(20000) + '"x"' + '}"'.repeat(20000);
      fs.writeFileSync(path.join(root, "settings.gradle"), `def s = ${nested}\ninclude(":app")\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("skips an interpolated include instead of inventing a module path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-interp-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(root, "${name}", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "${name}", "src", "main", "Ghost.kt"), "class Ghost\n");
      fs.writeFileSync(path.join(root, "settings.gradle"),
        'include(":${name}", ":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"),
        'include(":$name", ":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("bounds a word-form include at the statement semicolon", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-semicolon-"));
    try {
      for (const mod of ["app", "lib", "ghost"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"),
        "include ':app'; def note = ':ghost'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"),
        "include ':app', ':lib'; def note = ':ghost'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle"),
        "include ':app'; include ':lib'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("terminates on an unclosed quote at the interpolation depth cap and reads slashy strings after a close paren or across lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-slashy2-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      const settings = path.join(root, "settings.gradle");
      fs.writeFileSync(settings, 'if (flag) /a/*b/\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'def s = /line1\nline2 /* unclosed /\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'def s = $/a $/ b /* c/$\ninclude(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(settings, 'def note = "' + "${".repeat(33) + "'unclosed\n");
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(5000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps an apostrophe-bearing module name and the module after it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-apostrophe-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(root, "it's", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "it's", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), 'include("it\'s", ":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "modules", "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "modules", "app", "src", "main", "Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), 'include(":it\'s")\nproject(":it\'s").projectDir = file("modules/app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "settings.gradle"), "include('a\"b', ':app')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("ends a line comment at a bare CR", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-cr-"));
    try {
      for (const mod of ["app", "lib"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "Main.kt"), "class Main\n");
      }
      fs.writeFileSync(path.join(root, "settings.gradle"), '// note\rinclude(":app")\rinclude(":lib")\r');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "settings.gradle"), "def note = 'unterminated\rinclude(\":app\")\r");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not treat a division slash after a bracket as a slashy string opener", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-division-"));
    try {
      fs.mkdirSync(path.join(root, "app/src/main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app/src/main/Main.kt"), "class Main\n");
      fs.writeFileSync(path.join(root, "settings.gradle"), "def x = arr[0] / 2\ninclude ':app'\n/* c */\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("registers no module from an include whose .. segments are not leading", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "slop-gradle-dotdot-"));
    try {
      const root = path.join(parent, "proj");
      fs.mkdirSync(path.join(root, "app", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "Main.kt"), "class Main\n");
      fs.mkdirSync(path.join(parent, "outside", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(parent, "outside", "src", "main", "Main.kt"), "class Outside\n");
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":a:..:..:outside")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(parent, { recursive: true, force: true }); }
  });

});
