// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, justIncludedPaths } from "../src/scanner/inspect/includes.ts";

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
  it("follows just import and mod statements transitively", () => {
    const included = justIncludedPaths([
      {
        path: "justfile",
        bytes: bytes(
          [
            "import 'just/common.just'",
            'import? "just/optional.just"',
            "mod docker",
            "mod ci 'tools/ci'",
            "# import 'just/commented.just'",
            "note := \"import 'just/quoted.just'\"",
            "build:",
            "    import 'just/recipe-body.just'",
          ].join("\n"),
        ),
      },
      { path: "just/common.just", bytes: bytes("import '../shared/base.just'\n") },
      { path: "just/optional.just", bytes: bytes("") },
      { path: "shared/base.just", bytes: bytes("") },
      { path: "docker.just", bytes: bytes("") },
      { path: "tools/ci/mod.just", bytes: bytes("") },
      { path: "just/commented.just", bytes: bytes("") },
      { path: "just/quoted.just", bytes: bytes("") },
      { path: "just/recipe-body.just", bytes: bytes("") },
      { path: "just/unrelated.just", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["docker.just", "just/common.just", "just/optional.just", "shared/base.just", "tools/ci/mod.just"]);
  });
  it("does not resolve just imports outside the repository or pick a shadowed module file", () => {
    const included = justIncludedPaths([
      {
        path: "justfile",
        bytes: bytes(
          [
            "import '~/home.just'",
            "import '/abs/absolute.just'",
            "import 'missing.just'",
            "import? 'also-missing.just'",
            "import x'$HOME/expanded.just'",
            "mod absent",
            "mod pick",
            "import 'justfile'",
          ].join("\n"),
        ),
      },
      { path: "home.just", bytes: bytes("") },
      { path: "abs/absolute.just", bytes: bytes("") },
      { path: "expanded.just", bytes: bytes("") },
      { path: "pick.just", bytes: bytes("") },
      { path: "pick/justfile", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["justfile", "pick.just"]);
  });
  it("decodes just double-quoted escapes before resolving import and mod paths", () => {
    const included = justIncludedPaths([
      {
        path: "justfile",
        bytes: bytes(
          [
            'import "evil\\u{2e}just"',
            'import "tab\\tdir/inner.just"',
            'import "line\\nbreak.just"',
            'mod ci "tools/ci\\u{2e}just"',
            'import "\\u{7e}/home.just"',
            'import "\\u{2e}\\u{2e}/outside.just"',
          ].join("\n"),
        ),
      },
      { path: "evil.just", bytes: bytes("") },
      { path: "tab\tdir/inner.just", bytes: bytes("") },
      { path: "line\nbreak.just", bytes: bytes("") },
      { path: "tools/ci.just", bytes: bytes("") },
      { path: "home.just", bytes: bytes("") },
      { path: "outside.just", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual(["evil.just", "line\nbreak.just", "tab\tdir/inner.just", "tools/ci.just"]);
  });
});
