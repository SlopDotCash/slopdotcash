// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, premakeIncludedPaths } from "../src/scanner/inspect/includes.ts";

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
  it("follows Premake include() files, directories, and transitive dofile() calls", () => {
    const included = premakeIncludedPaths([
      {
        path: "premake5.lua",
        bytes: bytes(
          [
            'workspace "Demo"',
            'include "libs/core"',
            'include("tools/opts.lua")',
            "dofile 'scripts/setup.lua'",
            'dofileopt("scripts/maybe")',
          ].join("\n"),
        ),
      },
      { path: "libs/core/premake5.lua", bytes: bytes('include "../shared.lua"\n') },
      { path: "libs/shared.lua", bytes: bytes("-- shared\n") },
      { path: "tools/opts.lua", bytes: bytes("-- opts\n") },
      { path: "scripts/setup.lua", bytes: bytes("-- setup\n") },
      { path: "scripts/maybe.lua", bytes: bytes("-- maybe\n") },
    ]);
    expect([...included].sort()).toEqual([
      "libs/core/premake5.lua",
      "libs/shared.lua",
      "scripts/maybe.lua",
      "scripts/setup.lua",
      "tools/opts.lua",
    ]);
  });
  it("ignores Premake include mentions in comments and strings and non-literal calls", () => {
    const included = premakeIncludedPaths([
      {
        path: "premake5.lua",
        bytes: bytes(
          [
            '-- include "commented.lua"',
            '--[[ include "block.lua" ]]',
            'local note = "include \\"string.lua\\""',
            'includedirs { "src" }',
            'obj.include("method.lua")',
            'include(path.join(_SCRIPT_DIR, "joined.lua"))',
            'include("real" .. ".lua")',
            'include [[long.lua]]',
          ].join("\n"),
        ),
      },
      { path: "commented.lua", bytes: bytes("") },
      { path: "block.lua", bytes: bytes("") },
      { path: "string.lua", bytes: bytes("") },
      { path: "method.lua", bytes: bytes("") },
      { path: "joined.lua", bytes: bytes("") },
      { path: "real.lua", bytes: bytes("") },
      { path: "long.lua", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["long.lua", "real.lua"]);
  });

  it("follows Premake include/dofile literals wrapped in redundant parentheses", () => {
    const included = premakeIncludedPaths([
      {
        path: "premake5.lua",
        bytes: bytes(
          [
            'dofile(("scripts/evil.sh"))',
            'include(("libs/core"))',
            'dofile((( "scripts/nested.lua" )))',
            "dofile((someVariable))",
            'dofile(("scripts/evil.sh") .. suffix)',
          ].join("\n"),
        ),
      },
      { path: "scripts/evil.sh", bytes: bytes("-- evil\n") },
      { path: "libs/core/premake5.lua", bytes: bytes("-- core\n") },
      { path: "scripts/nested.lua", bytes: bytes("-- nested\n") },
    ]);
    expect([...included].sort()).toEqual([
      "libs/core/premake5.lua",
      "scripts/evil.sh",
      "scripts/nested.lua",
    ]);
  });
});
