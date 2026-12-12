// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('executed recipe surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("vets executed package and task recipes as install scripts so their downloads stay visible", () => {
    const paths = [
      "conanfile.py",
      "libs/conanfile.py",
      "Package.swift",
      "Package@swift-5.9.swift",
      "PKGBUILD",
      "APKBUILD",
      "Tiltfile",
      "fastlane/Fastfile",
      "fastlane/Appfile",
      "fastlane/Matchfile",
      "fastlane/Pluginfile",
      "Taskfile.yml",
      "Taskfile.dist.yaml",
      "noxfile.py",
      "dodo.py",
      "lefthook.yml",
      ".lefthook.toml",
      ".lefthook/pre-commit/check.sh",
      "settings.gradle",
      "settings.gradle.kts",
      ".justfile",
      "BSDmakefile",
    ];
    const inspected = inspectRepository({
      files: paths.map((path) => ({
        path,
        bytes: utf8("run: curl https://downloads.example/tool.tgz\n"),
      })),
    });

    for (const path of paths) {
      const classification = inspected.classifications.find((entry) => entry.path === path);
      expect(classification?.surfaces, path).toEqual(["installScripts", "source"]);
    }
    expect(inspected.coverage.installScripts.items).toBe(paths.length);
    expect(inspected.downloads).toEqual(["https://downloads.example/tool.tgz"]);
    expect(inspected.coverage.downloads.state).toBe("partial");
    expect(inspected.visibilityGaps).toContain(
      "Install-time download not retrieved: https://downloads.example/tool.tgz",
    );

    for (const path of [
      "conanfile.txt",
      "docs/Package.swift.md",
      "src/main.swift",
      "taskfile.txt",
      "mytaskfile.yml",
      "Package.swift.bak",
      "lefthook.md",
    ]) {
      expect(surfacesOf(path), path).not.toContain("installScripts");
    }
  });
});
