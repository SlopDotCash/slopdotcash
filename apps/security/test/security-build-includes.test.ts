// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gradleIncludedPaths, gypIncludedPaths } from "../src/scanner/inspect/includes.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe('build include scanners (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("resolves GYP includes keys formed with prefixed implicit string concatenation", () => {
    const result = gypIncludedPaths([
      {
        path: "binding.gyp",
        bytes: bytes(`{\n  "inc" r"ludes": ["hidden.inc"],\n  'in' u'cludes': ['second.txt']\n}\n`),
      },
      { path: "hidden.inc", bytes: bytes("{}\n") },
      { path: "second.txt", bytes: bytes("{}\n") },
    ]);
    expect([...result.included].sort()).toEqual(["hidden.inc", "second.txt"]);
    expect(result.unacquired).toEqual([]);
  });

  it("resolves multi-line CMake include() calls with intervening comments", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes("include(\n  # load helper\n  scripts/helper.inc\n)\n"),
      },
      { path: "scripts/helper.inc", bytes: bytes("message(STATUS ok)\n") },
    ]);
    expect([...included]).toEqual(["scripts/helper.inc"]);
  });

  it("preserves # inside quoted CMake include() paths and respects bracket comments", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes(
          [
            "#[[ multi-line bracket comment",
            "include(ignored.inc)",
            "]]",
            "#[[ inline comment ]] include(after-bracket.inc)",
            'include("dir#1/hash.inc")',
            'message("include(inside-string.inc)")',
          ].join("\n"),
        ),
      },
      { path: "ignored.inc", bytes: bytes("") },
      { path: "after-bracket.inc", bytes: bytes("") },
      { path: "dir#1/hash.inc", bytes: bytes("") },
      { path: "inside-string.inc", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["after-bracket.inc", "dir#1/hash.inc"]);
  });

  it("resolves CMake bracket-argument include() paths including [=[...]=] and leading newline", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes(
          [
            "include([[scripts/bracket.inc]])",
            "include([=[scripts/eq-bracket.inc]=])",
            "include([[\nscripts/nl-bracket.inc]])",
          ].join("\n"),
        ),
      },
      { path: "scripts/bracket.inc", bytes: bytes("") },
      { path: "scripts/eq-bracket.inc", bytes: bytes("") },
      { path: "scripts/nl-bracket.inc", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "scripts/bracket.inc",
      "scripts/eq-bracket.inc",
      "scripts/nl-bracket.inc",
    ]);
  });
  it("resolves CMake include() calls with a bare carriage return before the opening paren", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes(
          [
            "include\r(scripts/cr-name.inc)",
            "include \t\r(scripts/cr-mix-name.inc)",
            "include (scripts/space-name.inc)",
            "include\t(scripts/tab-name.inc)",
          ].join("\n"),
        ),
      },
      { path: "scripts/cr-name.inc", bytes: bytes("") },
      { path: "scripts/cr-mix-name.inc", bytes: bytes("") },
      { path: "scripts/space-name.inc", bytes: bytes("") },
      { path: "scripts/tab-name.inc", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "scripts/cr-mix-name.inc",
      "scripts/cr-name.inc",
      "scripts/space-name.inc",
      "scripts/tab-name.inc",
    ]);
  });
  it("does not resolve CMake include() calls with a line break or comment before the opening paren", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes(
          [
            "include\n(scripts/nl-name.inc)",
            "include\r\n(scripts/crlf-name.inc)",
            "include # load helper\n(scripts/comment-name.inc)",
          ].join("\n"),
        ),
      },
      { path: "scripts/nl-name.inc", bytes: bytes("") },
      { path: "scripts/crlf-name.inc", bytes: bytes("") },
      { path: "scripts/comment-name.inc", bytes: bytes("") },
    ]);
    expect([...included]).toEqual([]);
  });
  it("does not treat a bare include word inside another call as an include() call", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes("if(DEFINED X)\n  set(dirs include\n    (other))\nendif()\n"),
      },
      { path: "other", bytes: bytes("") },
    ]);
    expect([...included]).toEqual([]);
  });

  it("follows Gradle apply-from script plugins transitively", () => {
    const included = gradleIncludedPaths([
      {
        path: "build.gradle",
        bytes: bytes("apply from: 'gradle/publish.gradle'\napply plugin: 'java'\n"),
      },
      {
        path: "gradle/publish.gradle",
        bytes: bytes('apply(from: "../shared/signing.gradle")\n'),
      },
      { path: "shared/signing.gradle", bytes: bytes("") },
      { path: "gradle/unused.gradle", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["gradle/publish.gradle", "shared/signing.gradle"]);
  });
  it("follows Kotlin apply-from and ignores commented, quoted and interpolated Gradle paths", () => {
    const included = gradleIncludedPaths([
      {
        path: "settings.gradle.kts",
        bytes: bytes(
          [
            'apply(from = "gradle/repos.gradle.kts")',
            "// apply from: 'commented.gradle'",
            "/* apply from: 'blocked.gradle' */",
            'def note = "apply from: \'quoted.gradle\'"',
            'apply from: "$rootDir/interpolated.gradle"',
            "apply from: 'https://example.com/remote.gradle'",
          ].join("\n"),
        ),
      },
      { path: "gradle/repos.gradle.kts", bytes: bytes("") },
      { path: "commented.gradle", bytes: bytes("") },
      { path: "blocked.gradle", bytes: bytes("") },
      { path: "quoted.gradle", bytes: bytes("") },
      { path: "interpolated.gradle", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["gradle/repos.gradle.kts"]);
  });
  it("still follows Gradle apply-from after ordinary and non-nesting Groovy block comments", () => {
    const included = gradleIncludedPaths([
      {
        path: "build.gradle",
        bytes: bytes(
          [
            "/* license header */",
            "apply from: 'gradle/header.gradle'",
            "/*note*/ apply from: 'gradle/note.gradle'",
            "/* /* */ apply from: 'gradle/after-nested-lookalike.gradle'",
            "/* apply from: 'gradle/blocked.gradle' */",
          ].join("\n"),
        ),
      },
      { path: "gradle/header.gradle", bytes: bytes("") },
      { path: "gradle/note.gradle", bytes: bytes("") },
      { path: "gradle/after-nested-lookalike.gradle", bytes: bytes("") },
      { path: "gradle/blocked.gradle", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "gradle/after-nested-lookalike.gradle",
      "gradle/header.gradle",
      "gradle/note.gradle",
    ]);
  });
  it("keeps Kotlin block comments nested in .gradle.kts files", () => {
    const included = gradleIncludedPaths([
      {
        path: "build.gradle.kts",
        bytes: bytes(
          [
            "/* outer /* inner */",
            'apply(from = "gradle/hidden.gradle.kts")',
            "*/",
            'apply(from = "gradle/visible.gradle.kts")',
          ].join("\n"),
        ),
      },
      { path: "gradle/hidden.gradle.kts", bytes: bytes("") },
      { path: "gradle/visible.gradle.kts", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["gradle/visible.gradle.kts"]);
  });
});
