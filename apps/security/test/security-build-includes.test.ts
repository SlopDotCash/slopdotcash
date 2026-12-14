// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, xmakeIncludedPaths } from "../src/scanner/inspect/includes.ts";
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

  it("classifies xmake.lua as installScripts and follows transitive directory and multi-arg includes", () => {
    expect(surfacesOf("xmake.lua")).toContain("installScripts");
    expect(surfacesOf("libs/xmake.lua")).toContain("installScripts");
    const files = [
      { path: "xmake.lua", bytes: bytes("includes(\"libs\")\nincludes(\"tools/common.inc\", 'tools/extra.txt')") },
      { path: "libs/xmake.lua", bytes: bytes('includes("../shared/rules.inc")') },
      { path: "shared/rules.inc", bytes: bytes("") },
      { path: "tools/common.inc", bytes: bytes("") },
      { path: "tools/extra.txt", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["shared/rules.inc", "tools/common.inc", "tools/extra.txt"]);
  });

  it("ignores xmake includes in comments, strings, concatenation and variables, but accepts paren-less", () => {
    const files = [
      { path: "xmake.lua", bytes: bytes('-- includes("comment.inc")\n--[[ includes("block.inc") ]]\nlocal s = "includes("string.inc")"\nincludes("partial" .. suffix)\nincludes(dynamic)\nincludes "parenless.inc"') },
      { path: "comment.inc", bytes: bytes("") },
      { path: "block.inc", bytes: bytes("") },
      { path: "string.inc", bytes: bytes("") },
      { path: "partial", bytes: bytes("") },
      { path: "parenless.inc", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["parenless.inc"]);
  });

  it("expands xmake wildcard includes only to known files in one segment", () => {
    const files = [
      { path: "xmake.lua", bytes: bytes('includes("plugins/*.inc")') },
      { path: "plugins/a.inc", bytes: bytes("") },
      { path: "plugins/b.inc", bytes: bytes("") },
      { path: "plugins/nested/c.inc", bytes: bytes("") },
      { path: "plugins/readme.md", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["plugins/a.inc", "plugins/b.inc"]);
  });
  it("decodes Lua hex, decimal, unicode and whitespace-skip escapes in xmake includes() paths", () => {
    const files = [
      { path: "xmake.lua", bytes: bytes('includes("tools\\x2fcommon.inc")\nincludes("tools\\047extra.txt")\nincludes("tools/\\u{65}vil.inc")\nincludes("tools/\\z\n   skip.inc")\nincludes("tools\\qnope.inc")\n') },
      { path: "tools/common.inc", bytes: bytes("") },
      { path: "tools/extra.txt", bytes: bytes("") },
      { path: "tools/qnope.inc", bytes: bytes("") },
      { path: "tools/evil.inc", bytes: bytes("") },
      { path: "tools/skip.inc", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["tools/common.inc", "tools/evil.inc", "tools/extra.txt", "tools/skip.inc"]);
  });

it("skips non-UTF-8 xmake files instead of throwing", () => {
  const included = xmakeIncludedPaths([
    { path: "xmake.lua", bytes: bytes('includes("tools/common.inc")\n') },
    { path: "tools/common.inc", bytes: new Uint8Array([0xff, 0xfe, 0x00]) },
    { path: "sub/xmake.lua", bytes: new Uint8Array([0x80, 0x81, 0x00]) },
  ]);
  expect([...included]).toEqual(["tools/common.inc"]);
});
  it("follows transitive xmake includes() from non-xmake.lua files", () => {
    const files = [
      { path: "xmake.lua", bytes: bytes('includes("tools/common.inc")\n') },
      { path: "tools/common.inc", bytes: bytes('includes("shared/rules.inc")\n') },
      { path: "tools/shared/rules.inc", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["tools/common.inc", "tools/shared/rules.inc"]);
  });
  it("matches ** xmake wildcard includes() across directories", () => {
    const files = [
      { path: "xmake.lua", bytes: bytes('includes("plugins/**.inc")\nincludes("src/**/rules.inc")\n') },
      { path: "plugins/a.inc", bytes: bytes("") },
      { path: "plugins/nested/c.inc", bytes: bytes("") },
      { path: "plugins/readme.md", bytes: bytes("") },
      { path: "src/rules.inc", bytes: bytes("") },
      { path: "src/x/y/rules.inc", bytes: bytes("") },
      { path: "other/a.inc", bytes: bytes("") },
    ];
    expect([...xmakeIncludedPaths(files)].sort()).toEqual(["plugins/a.inc", "plugins/nested/c.inc", "src/rules.inc", "src/x/y/rules.inc"]);
  });
});
