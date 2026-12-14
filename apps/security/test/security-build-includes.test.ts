// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gnIncludedPaths, gypIncludedPaths } from "../src/scanner/inspect/includes.ts";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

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
  it("follows GN import() and exec_script() transitively, root-relative and relative", () => {
    const included = gnIncludedPaths([
      {
        path: "app/BUILD.gn",
        bytes: bytes(
          [
            'import("//build/config/features.gni")',
            'import("local/defs.gni")',
            'exec_script("//tools/gen.py", [ "in" ])',
          ].join("\n"),
        ),
      },
      { path: "build/config/features.gni", bytes: bytes('import("nested/more.gni")\n') },
      { path: "build/config/nested/more.gni", bytes: bytes("") },
      { path: "app/local/defs.gni", bytes: bytes('import("../shared.gni")\n') },
      { path: "app/shared.gni", bytes: bytes("") },
      { path: "tools/gen.py", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "app/local/defs.gni",
      "app/shared.gni",
      "build/config/features.gni",
      "build/config/nested/more.gni",
      "tools/gen.py",
    ]);
    expect(surfacesOf("app/BUILD.gn")).toContain("installScripts");
    expect(surfacesOf("build/config/features.gni")).toContain("installScripts");
  });

  it("ignores GN import() in comments and strings and interpolated paths", () => {
    const included = gnIncludedPaths([
      {
        path: "BUILD.gn",
        bytes: bytes(
          [
            '# import("commented.gni")',
            'x = "import(\\"in-string.gni\\")"',
            'import("$dir/dynamic.gni")',
            'import("real.gni")',
          ].join("\n"),
        ),
      },
      { path: "commented.gni", bytes: bytes("") },
      { path: "in-string.gni", bytes: bytes("") },
      { path: "dynamic.gni", bytes: bytes("") },
      { path: "real.gni", bytes: bytes("") },
    ]);
      expect([...included]).toEqual(["real.gni"]);
  });

  it("does not guess a GN path from a literal prefix of a concatenated argument", () => {
    const included = gnIncludedPaths([
      {
        path: "BUILD.gn",
        bytes: bytes(
          [
            'exec_script("//tools/run" + ext, [])',
            'import("//build/defs" + "$suffix.gni")',
            'exec_script("//tools/gen" + ".py", [])',
            'import("local/" + "defs.gni")',
          ].join("\n"),
        ),
      },
      { path: "tools/run", bytes: bytes("") },
      { path: "tools/run.py", bytes: bytes("") },
      { path: "build/defs", bytes: bytes("") },
      { path: "build/defs.gni", bytes: bytes("") },
      { path: "tools/gen.py", bytes: bytes("") },
      { path: "local/defs.gni", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["local/defs.gni", "tools/gen.py"]);
  });
});
