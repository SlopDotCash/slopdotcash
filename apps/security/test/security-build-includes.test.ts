// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, makeIncludedPaths } from "../src/scanner/inspect/includes.ts";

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

  it("resolves GNU and BSD make include directives transitively", () => {
    const included = makeIncludedPaths([
      {
        path: "Makefile",
        bytes: bytes(
          [
            "include mk/defs.inc mk/rules.txt # shared rules",
            "-include optional.inc",
            "sinclude silent.inc",
            "include mk/cont.inc \\",
            "  mk/more.inc",
            '.include "mk/bsd.inc"',
            "include sub/../mk/up.inc",
          ].join("\n"),
        ),
      },
      { path: "mk/defs.inc", bytes: bytes("include nested.inc\n") },
      { path: "mk/nested.inc", bytes: bytes("") },
      { path: "mk/rules.txt", bytes: bytes("") },
      { path: "optional.inc", bytes: bytes("") },
      { path: "silent.inc", bytes: bytes("") },
      { path: "mk/cont.inc", bytes: bytes("") },
      { path: "mk/more.inc", bytes: bytes("") },
      { path: "mk/bsd.inc", bytes: bytes("") },
      { path: "mk/up.inc", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "mk/bsd.inc",
      "mk/cont.inc",
      "mk/defs.inc",
      "mk/more.inc",
      "mk/nested.inc",
      "mk/rules.txt",
      "mk/up.inc",
      "optional.inc",
      "silent.inc",
    ]);
  });
  it("does not resolve make include words in recipes, define blocks, comments or variables", () => {
    const included = makeIncludedPaths([
      {
        path: "GNUmakefile",
        bytes: bytes(
          [
            "all:",
            "\tinclude recipe.inc",
            "define TEMPLATE",
            "include defined.inc",
            "endef",
            "# include commented.inc",
            "include $(GENERATED)",
            '.include <sys.inc>',
            "include real.inc",
          ].join("\n"),
        ),
      },
      { path: "recipe.inc", bytes: bytes("") },
      { path: "defined.inc", bytes: bytes("") },
      { path: "commented.inc", bytes: bytes("") },
      { path: "sys.inc", bytes: bytes("") },
      { path: "real.inc", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["real.inc"]);
  });
});
