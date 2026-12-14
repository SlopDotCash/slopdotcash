// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, msbuildIncludedPaths } from "../src/scanner/inspect/includes.ts";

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

  it("follows MSBuild Import Project paths transitively", () => {
    const result = msbuildIncludedPaths([
      {
        path: "src/app/app.csproj",
        bytes: bytes(
          '<Project><Import Project="..\\build\\common.inc" />' +
            '<ImportGroup Condition="true"><Import Project="$(MSBuildThisFileDirectory)release.xml" /></ImportGroup></Project>',
        ),
      },
      { path: "src/build/common.inc", bytes: bytes('<Project><Import Project="nested/more.txt" /></Project>') },
      { path: "src/build/nested/more.txt", bytes: bytes("more") },
      { path: "src/app/release.xml", bytes: bytes("<Project />") },
    ]);
    expect([...result].sort()).toEqual([
      "src/app/release.xml",
      "src/build/common.inc",
      "src/build/nested/more.txt",
    ]);
  });

  it("ignores MSBuild imports in comments and CDATA, SDK imports, and unresolved properties", () => {
    const result = msbuildIncludedPaths([
      {
        path: "app.csproj",
        bytes: bytes(
          '<Project><!-- <Import Project="commented.inc" /> -->' +
            '<![CDATA[<Import Project="cdata.inc" />]]>' +
            '<Import Project="Sdk.props" Sdk="Microsoft.NET.Sdk" />' +
            '<Import Project="$(NuGetPackageRoot)pkg/build.inc" />' +
            '<import project="lower.inc" /></Project>',
        ),
      },
      { path: "commented.inc", bytes: bytes("x") },
      { path: "cdata.inc", bytes: bytes("x") },
      { path: "Sdk.props", bytes: bytes("x") },
      { path: "pkg/build.inc", bytes: bytes("x") },
      { path: "lower.inc", bytes: bytes("x") },
    ]);
    expect([...result]).toEqual(["lower.inc"]);
  });

  it("expands MSBuild import wildcards and decodes XML entities", () => {
    const result = msbuildIncludedPaths([
      {
        path: "app/app.csproj",
        bytes: bytes('<Project><Import Project="build/*.inc" /><Import Project="a&amp;b.inc" /></Project>'),
      },
      { path: "app/build/one.inc", bytes: bytes("x") },
      { path: "app/build/two.inc", bytes: bytes("x") },
      { path: "app/build/deep/three.inc", bytes: bytes("x") },
      { path: "app/a&b.inc", bytes: bytes("x") },
    ]);
    expect([...result].sort()).toEqual(["app/a&b.inc", "app/build/one.inc", "app/build/two.inc"]);
  });
});
