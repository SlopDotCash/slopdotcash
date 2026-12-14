// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, wafIncludedPaths } from "../src/scanner/inspect/includes.ts";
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
  it("follows Waf load() tools from a repo tooldir, transitively", () => {
    expect(surfacesOf("wscript")).toContain("installScripts");
    expect(surfacesOf("tools/mytool.py")).not.toContain("installScripts");

    const included = wafIncludedPaths([
      {
        path: "wscript",
        bytes: bytes(
          [
            "def configure(conf):",
            "    conf.load('compiler_c')",
            "    conf.load('mytool helper', tooldir='tools')",
            "def options(opt):",
            "    opt.load('opts', tooldir=['tools', 'vendor/tools'])",
          ].join("\n"),
        ),
      },
      { path: "tools/mytool.py", bytes: bytes("def configure(ctx):\n    ctx.load('nested', tooldir='more')\n") },
      { path: "tools/helper.py", bytes: bytes("") },
      { path: "tools/more/nested.py", bytes: bytes("") },
      { path: "vendor/tools/opts.py", bytes: bytes("") },
      { path: "compiler_c.py", bytes: bytes("") },
    ]);
    expect([...included].sort()).toEqual([
      "tools/helper.py",
      "tools/more/nested.py",
      "tools/mytool.py",
      "vendor/tools/opts.py",
    ]);
  });
  it("resolves Waf tooldir relative to a subdirectory wscript_build", () => {
    const included = wafIncludedPaths([
      { path: "sub/wscript_build", bytes: bytes("def build(bld):\n    bld.load('gen', tooldir='../tools')\n") },
      { path: "tools/gen.py", bytes: bytes("") },
      { path: "sub/tools/gen.py", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["tools/gen.py"]);
  });

it("resolves Waf tooldir relative to the repo root, with sibling fallback", () => {
  const included = wafIncludedPaths([
    {
      path: "sub/wscript",
      bytes: bytes("opt.load('x', tooldir='tools')\nopt.load('y', tooldir='tools')\n"),
    },
    { path: "tools/x.py", bytes: bytes("") },
    { path: "sub/tools/y.py", bytes: bytes("") },
  ]);
  expect([...included].sort()).toEqual(["sub/tools/y.py", "tools/x.py"]);
});
  it("does not guess Waf load() tools from comments, strings, variables, or partial literals", () => {
    const included = wafIncludedPaths([
      {
        path: "wscript",
        bytes: bytes(
          [
            "# conf.load('commented', tooldir='tools')",
            "DOC = \"conf.load('instring', tooldir='tools')\"",
            "def configure(conf):",
            "    conf.load(name, tooldir='tools')",
            "    conf.load('partial' + suffix, tooldir='tools')",
            "    conf.load('vartdir', tooldir=TOOL_DIR)",
            "    conf.load('concat' 'enated', tooldir='tools')",
          ].join("\n"),
        ),
      },
      { path: "tools/commented.py", bytes: bytes("") },
      { path: "tools/instring.py", bytes: bytes("") },
      { path: "tools/partial.py", bytes: bytes("") },
      { path: "tools/vartdir.py", bytes: bytes("") },
      { path: "tools/concatenated.py", bytes: bytes("") },
    ]);
    expect([...included]).toEqual(["tools/concatenated.py"]);
  });
});
