// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, zigIncludedPaths } from "../src/scanner/inspect/includes.ts";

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
  it("follows Zig build.zig @import files transitively", () => {
    const files = [
      {
        path: "build.zig",
        bytes: bytes(
          [
            'const std = @import("std");',
            'const helper = @import("build/helper.zig");',
            'const escaped = @import("build/esc\\u{61}ped.zig");',
          ].join("\n"),
        ),
      },
      { path: "build/helper.zig", bytes: bytes('const flags = @import("../shared/flags.zig");') },
      { path: "shared/flags.zig", bytes: bytes("pub const x = 1;") },
      { path: "build/escaped.zig", bytes: bytes("pub const y = 2;") },
      { path: "sub/build.zig", bytes: bytes('const local = @import("local.zig");') },
      { path: "sub/local.zig", bytes: bytes("pub const z = 3;") },
    ];
    expect([...zigIncludedPaths(files)].sort()).toEqual([
      "build/escaped.zig",
      "build/helper.zig",
      "shared/flags.zig",
      "sub/local.zig",
    ]);
  });

  it("ignores Zig @import spellings in comments, strings and multiline strings", () => {
    const build = [
      '// @import("comment.zig")',
      'const s = "@import(\"string.zig\")";',
      'const ml = \\\\',
      '    \\\\ @import("multiline.zig")',
      '    ;',
      "const at = '@';",
      "const quote = '\'';",
      'const std = @import("std");',
      'const builtin = @import("builtin");',
      'const pkg = @import("some_package");',
      'const missing = @import("missing.zig");',
      'const outside = @import("../outside.zig");',
      'const real = @import("real.zig");',
    ].join("\n");
    const files = [
      { path: "build.zig", bytes: bytes(build) },
      { path: "comment.zig", bytes: bytes("") },
      { path: "string.zig", bytes: bytes("") },
      { path: "multiline.zig", bytes: bytes("") },
      { path: "outside.zig", bytes: bytes("") },
      { path: "real.zig", bytes: bytes("") },
      { path: "src/main.zig", bytes: bytes('const h = @import("main_helper.zig");') },
      { path: "src/main_helper.zig", bytes: bytes("") },
    ];
    expect([...zigIncludedPaths(files)].sort()).toEqual(["real.zig"]);
  });
  it("follows Zig @import comptime string expressions, .zon and case-variant suffixes", () => {
    const build = [
      "const multiline = @import(",
      "    \\\\build/multiline.zig",
      ");",
      'const concat = @import("build/" ++ "concat.zig");',
      'const paren = @import(("build/paren.zig"));',
      'const mixed = @import(("build/" ++ "mixed") ++ ".zig");',
      'const utf8 = @import("build/\\xc3\\xa9.zig");',
      'const manifest = @import("deps/manifest.zon");',
      'const upper = @import("build/helper.ZIG");',
      'const upperZon = @import("deps/upper.ZON");',
      'const invalidUtf8 = @import("build/\\xff.zig");',
      'const surrogate = @import("build/\\u{d800}.zig");',
      'const text = @import("build/notes.txt");',
    ].join("\n");
    const files = [
      { path: "build.zig", bytes: bytes(build) },
      { path: "build/multiline.zig", bytes: bytes("") },
      { path: "build/concat.zig", bytes: bytes("") },
      { path: "build/paren.zig", bytes: bytes("") },
      { path: "build/mixed.zig", bytes: bytes("") },
      { path: "build/é.zig", bytes: bytes("") },
      { path: "deps/manifest.zon", bytes: bytes("") },
      { path: "build/helper.ZIG", bytes: bytes("") },
      { path: "deps/upper.ZON", bytes: bytes("") },
      { path: "build/notes.txt", bytes: bytes("") },
    ];
    expect([...zigIncludedPaths(files)].sort()).toEqual([
      "build/concat.zig",
      "build/helper.ZIG",
      "build/mixed.zig",
      "build/multiline.zig",
      "build/paren.zig",
      "build/é.zig",
      "deps/manifest.zon",
      "deps/upper.ZON",
    ]);
  });
});
