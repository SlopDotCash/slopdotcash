import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("swift package target path (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Package.swift targets at a custom path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-pkg-"));
    try {
      for (const dir of ["Modules/App", "Modules/Lib", "Modules/Old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .executableTarget(name: "App", path: "Modules/App"),\n  .target(name: "Lib", dependencies: [], path: "Modules/Lib"),\n  // .target(name: "Old", path: "Modules/Old"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a target whose nested dependency call precedes its custom path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-nested-"));
    try {
      for (const dir of ["Modules/App", "Modules/Lib", "Modules/Old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      for (const dir of ["Modules/Escape", "Modules/Abs"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .executableTarget(name: "App", dependencies: [.product(name: "Dep", package: "dep")], path: "Modules/App"),\n  .target(name: "Lib", dependencies: [.byName(name: "Helper")], path: "Modules/Lib"),\n  .target(name: "Escape", path: "Modules/../Modules/Escape"),\n  .target(name: "Abs", path: "' + path.join(root, "Modules", "Abs") + '"),\n  // .target(name: "Old", path: "Modules/Old"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers custom-pathed test, plugin, and macro targets", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-test-target-"));
    try {
      for (const dir of ["Modules/AppTests", "Modules/Plugin", "Modules/Macro", "Modules/OldTests", "Modules/EscapeTests", "Modules/AbsTests"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .testTarget(name: "AppTests", dependencies: ["Lib"], path: "Modules/AppTests"),\n  .plugin(name: "P", capability: .buildTool(), path: "Modules/Plugin"),\n  .macro(name: "M", dependencies: [.product(name: "SwiftSyntaxMacros", package: "swift-syntax")], path: "Modules/Macro"),\n  .testTarget(name: "Escape", path: "Modules/../Modules/EscapeTests"),\n  .testTarget(name: "Abs", path: "' + path.join(root, "Modules", "AbsTests") + '"),\n  // .testTarget(name: "Old", path: "Modules/OldTests"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("only a depth-one path label counts, through nested comments and string forms", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-depth-"));
    try {
      for (const dir of ["Modules/Lib", "Modules/Docs", "Modules/Raw", "Modules/Interp", "Modules/Trail", "Modules/Ghost", "Modules/Phantom"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "Lib", dependencies: [.target(name: "Inner", path: "Modules/Ghost")], exclude: ["path: \\"Modules/Ghost\\""], path: "Modules/Lib"),\n  .target(name: "Docs", exclude: ["""\n    ) path: "Modules/Ghost"\n    """], path: "Modules/Docs"),\n  .target(name: "Raw", exclude: [#" ) path: "Modules/Ghost" "#], path: "Modules/Raw"),\n  .target(name: "Interp\\(foo(")"))", path: "Modules/Interp"),\n  /* outer /* inner */ .target(name: "Phantom", path: "Modules/Phantom") */\n  .target(name: "Trail", path: "Modules/Trail"), // .target(name: "Ghost", path: "Modules/Ghost")\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(5);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds interpolation nesting, recovers after an unterminated string, and pins closing hashes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-recover-"));
    try {
      for (const dir of ["Modules/Lib", "Modules/Deep", "Modules/Raw"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      let deep = '"x"';
      for (let n = 0; n < 100; n++) deep = '"\\(f(' + deep + '))"';
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "Broken", exclude: ["""\n    oops never closed\n  ], path: "Modules/Lib"),\n  .target(name: ' + deep + ', path: "Modules/Deep"),\n  .target(name: "Raw", exclude: [#" ) path: "Modules/Ghost" "##], path: #"Modules/Raw"##),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a target path symlinked outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-outside-"));
    try {
      fs.mkdirSync(path.join(root, "Sources", "One"), { recursive: true });
      fs.writeFileSync(path.join(root, "Sources", "One", "One.swift"), "public let x = 1\n");
      fs.writeFileSync(path.join(outside, "Linked.swift"), "public let x = 1\n");
      fs.symlinkSync(outside, path.join(root, "Sources", "Linked"), "dir");
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "P", targets: [.target(name: "One", path: "Sources/One"), .target(name: "Linked", path: "Sources/Linked")])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("an out-of-range unicode escape drops only its own target", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-badesc-"));
    try {
      fs.mkdirSync(path.join(root, "Modules", "Lib"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules", "Lib", "Main.swift"), "struct Main {}\n");
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "P", targets: [.target(name: "Bad", path: "Modules/\\u{110000}"), .target(name: "Surr", path: "Modules/\\u{D800}"), .target(name: "Lib", path: "Modules/Lib")])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a target path written as a multiline string literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-multiline-"));
    try {
      for (const dir of ["Modules/Lib", "Modules/Raw"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "P", targets: [\n  .target(name: "Lib", path: """\n    Modules/Lib\n    """),\n  .target(name: "Raw", path: #"""Modules/Raw"""#),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a Package.swift symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "Modules", "Lib"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules", "Lib", "Main.swift"), "struct Main {}\n");
      const manifest = 'let package = Package(name: "P", targets: [.target(name: "Lib", path: "Modules/Lib")])\n';
      fs.writeFileSync(path.join(outside, "Package.swift"), manifest);
      fs.symlinkSync(path.join(outside, "Package.swift"), path.join(root, "Package.swift"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "Package.swift"));
      fs.writeFileSync(path.join(root, "Package-manifest.swift"), manifest);
      fs.symlinkSync(path.join(root, "Package-manifest.swift"), path.join(root, "Package.swift"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a target whose path is the package root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-root-target-"));
    try {
      fs.writeFileSync(path.join(root, "Main.swift"), "struct Main {}\n");
      fs.writeFileSync(path.join(root, "Other.swift"), "struct Other {}\n");
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "P", targets: [.target(name: "Lib", dependencies: [.product(name: "Dep", package: "dep")], path: ".")])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "P", targets: [.target(name: "Lib", path: "./")])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers default-layout targets, does not scan binaryTarget artifact paths, and refuses invalid escapes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-default-"));
    try {
      for (const dir of ["Sources/App", "Tests/AppTests", "Vendor/Bin", "Modules/Qpp"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.swift"), "let x = 1\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), [
        "let package = Package(name: \"App\", targets: [",
        "  .target(name: \"App\"),",
        "  .testTarget(name: \"AppTests\", dependencies: [\"App\"]),",
        "  .binaryTarget(name: \"Bin\", path: \"Vendor/Bin\"),",
        "  .testTarget(name: \"Bad\", path: \"Modules/\\qpp\"),",
        "])\n",
      ].join("\n"));
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a plugin at its default Plugins layout and drops an undecodable explicit path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-plugin-default-"));
    try {
      for (const dir of ["Plugins/P", "Tests/Bad"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.swift"), "let x = 1\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), [
        "let package = Package(name: \"App\", targets: [",
        "  .plugin(name: \"P\", capability: .buildTool()),",
        "  .testTarget(name: \"Bad\", path: \"Modules/\\qpp\"),",
        "])\n",
      ].join("\n"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a concatenated path or name as its first literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-concat-"));
    try {
      for (const dir of ["Modules/Foo", "Modules/Bar", "Tests/BadTests", "Tests/OtherTests"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "client.swift"), "let x = 1\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), "let package = Package(name: \"App\", targets: [.target(name: \"Foo\", path: \"Modules/\" + \"Foo\")])\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Package.swift"), "let package = Package(name: \"App\", targets: [.testTarget(name: \"Bad\" + \"Tests\")])\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Package.swift"), "let package = Package(name: \"App\", targets: [.target(name: \"Foo\", path: \"Modules/Foo\")])\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("refuses a target with a duplicated path or name label, and pins pathSeen suppression", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-dup-"));
    try {
      for (const dir of ["Modules/App", "Modules/Other", "Modules/Good"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "App", path: "Modules/App", path: "Modules/Other"),\n  .target(name: "Lib", name: "Lib2", path: "Modules/App"),\n  .target(name: "Broken", path: "Modules/\\(suffix)"),\n  .target(name: "Good", path: "Modules/Good"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "App", path: "Modules/App"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a target whose path is nil at the default layout", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-nil-path-"));
    try {
      for (const dir of ["Sources/App", "Tests/AppTests", "Modules/Lib"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "App", path: nil),\n  .testTarget(name: "AppTests", dependencies: ["App"], path: nil),\n  .target(name: "Lib", path: "Modules/Lib"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("returns promptly on a long hash run and still reads a raw-string path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-hash-run-"));
    try {
      fs.mkdirSync(path.join(root, "Modules/Raw"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules/Raw", "Main.swift"), "struct Main {}\n");
      fs.writeFileSync(path.join(root, "Package.swift"), "#".repeat(80000) + '\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "Raw", path: #"Modules/Raw"#),\n])\n');
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(1500);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read a plugin or target dependency carrying package: as a declaration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-pkgdep-"));
    try {
      for (const dir of ["Plugins/Foo", "Modules/Foo", "Sources/Bar", "Plugins/Plug"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"),
        '// swift-tools-version:5.9\nimport PackageDescription\n' +
        'let deps: [Target.Dependency] = [.plugin(name: "Foo", package: "Bar"), .target(name: "Foo", package: "Bar", path: "Modules/Foo")]\n' +
        'let package = Package(name: "X", targets: [\n' +
        '  .target(name: "Bar", dependencies: [.target(name: "Foo", package: "Bar", path: "Modules/Foo")]),\n' +
        '  .plugin(name: "Plug", capability: .buildTool()),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("treats path .none as absent and ignores a ternary path label", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-1834-"));
    try {
      for (const dir of ["Plugins/App", "Modules/App", "ghost"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Modules/App/Extra.swift"), "struct Extra {}\n");
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "X", targets: [.plugin(name: "App", path: .none)])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "X", targets: [.target(name: "App", path: "Modules/App", publicHeadersPath: flag ? path : "ghost")])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a Swift multiline target path with a line continuation, plain and raw", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-continuation-"));
    try {
      fs.mkdirSync(path.join(root, "Modules/App"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules/App/App.swift"), "struct App {}\n");
      for (const [open, close, continuation] of [['"""', '"""', "\\"], ['#"""', '"""#', "\\#"]] as const) {
      fs.writeFileSync(path.join(root, "Package.swift"), [
        "// swift-tools-version: 5.9",
        "import PackageDescription",
        'let package = Package(name: "Demo", targets: [',
        '  .target(name: "App", path: ' + open,
        "    Modules/" + continuation,
        "    App",
        "    " + close + "),",
        "])",
        "",
      ].join("\n"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not read an oversized Package.swift", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "Modules/App"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules/App/App.swift"), "struct App {}\n");
      const manifest = 'let package = Package(name: "X", targets: [.target(name: "App", path: "Modules/App")])\n';
      fs.writeFileSync(path.join(root, "Package.swift"), manifest);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Package.swift"), "//" + "x".repeat(1048576) + "\n" + manifest);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not read a path label inside a string interpolation as the target path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-interp-"));
    try {
      for (const dir of ["Modules/App", "Modules/Decoy", "Sources/App"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "App", path: "Modules/App"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .target(name: "\\(path: "Modules/Decoy")"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers systemLibrary targets at an explicit path and the default layout", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-system-library-"));
    try {
      for (const dir of ["Modules/CLib", "Sources/CLib"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .systemLibrary(name: "CLib", path: "Modules/CLib", pkgConfig: "clib"),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Package.swift"), '// swift-tools-version:5.9\nimport PackageDescription\nlet package = Package(name: "X", targets: [\n  .systemLibrary(name: "CLib", pkgConfig: "clib", providers: [.apt(["libclib-dev"])]),\n])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ends a line comment at a bare CR", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-cr-"));
    try {
      fs.mkdirSync(path.join(root, "Modules/App"), { recursive: true });
      fs.writeFileSync(path.join(root, "Modules/App/Main.swift"), "struct Main {}\n");
      fs.writeFileSync(path.join(root, "Package.swift"), '// note\rlet package = Package(name: "X", targets: [.target(name: "App", path: "Modules/App")])\r');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Package.swift"), 'let note = "unterminated\rlet package = Package(name: "X", targets: [.target(name: "App", path: "Modules/App")])\r');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("preserves a trailing space in a Swift target directory name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-swift-space-"));
    try {
      for (const dir of ["Modules/App ", "Modules/Lib "]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Main.swift"), "struct Main {}\n");
      }
      fs.writeFileSync(path.join(root, "Package.swift"), 'let package = Package(name: "X", targets: [.target(name: "App", path: "Modules/App "), .target(name: "Lib", path: """\n    Modules/Lib \n    """)])\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
