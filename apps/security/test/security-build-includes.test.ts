// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, sconsIncludedPaths } from "../src/scanner/inspect/includes.ts";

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

  it("follows SConscript() script paths transitively, ignoring comments, strings and SConscriptChdir", () => {
    const included = sconsIncludedPaths([
      {
        path: "SConstruct",
        bytes: bytes(
          [
            "# SConscript('commented.py')",
            'DOC = "SConscript(\'in-string.py\')"',
            "SConscript('tools/build.py')",
            "env.SConscript(['lib/one.py', \"lib/two.py\"], exports='env')",
            "SConscript(Split('a/first.py b/second.py'))",
            "SConscript('#top/root.py')",
            "SConscriptChdir(1)",
          ].join("\n"),
        ),
      },
      { path: "tools/build.py", bytes: bytes("SConscript('nested/deep.py')\n") },
      { path: "tools/nested/deep.py", bytes: bytes("") },
      { path: "lib/one.py", bytes: bytes("") },
      { path: "lib/two.py", bytes: bytes("") },
      { path: "a/first.py", bytes: bytes("") },
      { path: "b/second.py", bytes: bytes("") },
      { path: "top/root.py", bytes: bytes("") },
      { path: "commented.py", bytes: bytes("") },
      { path: "in-string.py", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "a/first.py",
      "b/second.py",
      "lib/one.py",
      "lib/two.py",
      "tools/build.py",
      "tools/nested/deep.py",
      "top/root.py",
    ]);
  });

  it("resolves SConscript(dirs=..., name=...) and leaves unresolved paths out", () => {
    const included = sconsIncludedPaths([
      {
        path: "SConstruct",
        bytes: bytes(
          [
            "SConscript(dirs=['src', 'doc'])",
            "SConscript(dirs='sub', name='MyBuild.py')",
            "SConscript(dirs=['x', 'y'], name='alt.py', exports=['env'])",
            "SConscript(some_var)",
            "SConscript(f'gen/{variant}.py')",
            "SConscript('/abs/path.py')",
            "SConscript('../escape.py')",
            "SConscript('missing.py')",
            "other(dirs='nope', name='no.py')",
          ].join("\n"),
        ),
      },
      { path: "src/SConscript", bytes: bytes("") },
      { path: "doc/SConscript", bytes: bytes("") },
      { path: "sub/MyBuild.py", bytes: bytes("") },
      { path: "x/alt.py", bytes: bytes("") },
      { path: "y/alt.py", bytes: bytes("") },
      { path: "abs/path.py", bytes: bytes("") },
      { path: "escape.py", bytes: bytes("") },
      { path: "nope/no.py", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["doc/SConscript", "src/SConscript", "sub/MyBuild.py", "x/alt.py", "y/alt.py"]);
  });

  it("follows SConscript comments, escapes, Split, implicit concatenation, and #-paths", () => {
    const included = sconsIncludedPaths([
      {
        path: "sub/SConstruct",
        bytes: bytes(
          [
            "SConscript([",
            "  # comment with 'fake/SConscript'",
            "  'a/SConscript', # trailing comment",
            '  "b" "/SConscript",',
            "])",
            "SConscript('esc\\x2fSConscript')",
            "SConscript(\"\\u0063/SConscript\")",
            "SConscript(\"\\U00000064/SConscript\")",
            "SConscript('\\145/SConscript')",
            "SConscript('f\\",
            "/SConscript')",
            "SConscript(env.Split('g/SConscript h/SConscript'))",
            "SConscript(('i' '/SConscript', 'j/SConscript'))",
            "SConscript('#top/SConscript')",
          ].join("\n"),
        ),
      },
      { path: "sub/a/SConscript", bytes: bytes("SConscript('#nested/SConscript')\n") },
      { path: "sub/b/SConscript", bytes: bytes("") },
      { path: "sub/esc/SConscript", bytes: bytes("") },
      { path: "sub/c/SConscript", bytes: bytes("") },
      { path: "sub/d/SConscript", bytes: bytes("") },
      { path: "sub/e/SConscript", bytes: bytes("") },
      { path: "sub/f/SConscript", bytes: bytes("") },
      { path: "sub/g/SConscript", bytes: bytes("") },
      { path: "sub/h/SConscript", bytes: bytes("") },
      { path: "sub/i/SConscript", bytes: bytes("") },
      { path: "sub/j/SConscript", bytes: bytes("") },
      { path: "sub/top/SConscript", bytes: bytes("") },
      { path: "sub/nested/SConscript", bytes: bytes("") },
      { path: "top/SConscript", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "sub/a/SConscript",
      "sub/b/SConscript",
      "sub/c/SConscript",
      "sub/d/SConscript",
      "sub/e/SConscript",
      "sub/esc/SConscript",
      "sub/f/SConscript",
      "sub/g/SConscript",
      "sub/h/SConscript",
      "sub/i/SConscript",
      "sub/j/SConscript",
      "sub/nested/SConscript",
      "sub/top/SConscript",
    ]);
  });
});
