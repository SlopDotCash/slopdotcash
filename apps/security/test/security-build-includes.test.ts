// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { autotoolsIncludedPaths, cmakeIncludedPaths, gypIncludedPaths } from "../src/scanner/inspect/includes.ts";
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

  it("follows Autotools m4_include() transitively into files of any extension", () => {
    const included = autotoolsIncludedPaths([
      {
        path: "configure.ac",
        bytes: bytes("AC_INIT([x], [1])\nAC_CONFIG_MACRO_DIR([m4])\nm4_include([m4/helper.txt])\n"),
      },
      { path: "m4/helper.txt", bytes: bytes("m4_sinclude([nested/more.inc])\n") },
      { path: "m4/nested/more.inc", bytes: bytes("") },
      { path: "unrelated.txt", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["m4/helper.txt", "m4/nested/more.inc"]);
    expect(surfacesOf("configure.ac")).toContain("installScripts");
    expect(surfacesOf("m4/helper.txt")).not.toContain("installScripts");
  });
  it("resolves m4_include() through declared macro dirs and ignores comments, quoted text, and variables", () => {
    const included = autotoolsIncludedPaths([
      {
        path: "configure.ac",
        bytes: bytes(
          [
            "AC_CONFIG_MACRO_DIRS([m4 macros])",
            "m4_include([only.txt])",
            "dnl m4_include([commented.txt])",
            "AC_MSG_NOTICE([m4_include([quoted.txt])])",
            "m4_include([$dir/var.txt])",
            "m4_include([missing.txt])",
          ].join("\n"),
        ),
      },
      { path: "m4/only.txt", bytes: bytes("") },
      { path: "commented.txt", bytes: bytes("") },
      { path: "quoted.txt", bytes: bytes("") },
      { path: "var.txt", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["m4/only.txt"]);
  });
  it("counts an included .m4 seed file listed after configure.ac", () => {
    // The .m4 file is itself an Autotools seed and is listed after
    // configure.ac, so it is visited (and marked seen) before
    // configure.ac is read; being seen must not keep it out of the
    // included set once configure.ac includes it.
    const included = autotoolsIncludedPaths([
      { path: "configure.ac", bytes: bytes("m4_include([m4/seed.m4])\n") },
      { path: "m4/seed.m4", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["m4/seed.m4"]);
  });
  it("follows backtick-quoted and bare m4_include() arguments from aclocal.m4 and included files", () => {
    const included = autotoolsIncludedPaths([
      { path: "aclocal.m4", bytes: bytes("m4_include(`legacy.txt')\n") },
      { path: "legacy.txt", bytes: bytes("m4_include( plain.inc )\n") },
      { path: "plain.inc", bytes: bytes("") },
      { path: "tools/extra.m4", bytes: bytes("m4_include([\n  spaced.txt\n])\n") },
      { path: "tools/spaced.txt", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["legacy.txt", "plain.inc", "tools/spaced.txt"]);
  });
});
