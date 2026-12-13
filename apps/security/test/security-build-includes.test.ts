// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { antIncludedPaths, cmakeIncludedPaths, gypIncludedPaths } from "../src/scanner/inspect/includes.ts";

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
  it("resolves Ant import and include files transitively from build.xml", () => {
    const included = antIncludedPaths([
      { path: "build.xml", bytes: bytes(['<project name="demo" default="build">','  <import file="common/macros.xml"/>',"  <include file='${basedir}/tasks/extra.xml' as='extra'/>",'  <import file="dir&#47;entity.xml" optional="true"/>','  <import file="a&amp;b.xml"/>',"</project>"].join("\n")) },
      { path: "common/macros.xml", bytes: bytes('<project><import file="../shared/base.xml"/></project>') },
      { path: "shared/base.xml", bytes: bytes("<project/>") },
      { path: "tasks/extra.xml", bytes: bytes('<project><include file="deep/nested.xml"/></project>') },
      { path: "tasks/deep/nested.xml", bytes: bytes("<project/>") },
      { path: "dir/entity.xml", bytes: bytes("<project/>") },
      { path: "a&b.xml", bytes: bytes("<project/>") },
      { path: "sub/build.xml", bytes: bytes('<project><import file="sibling.xml"/></project>') },
      { path: "sub/sibling.xml", bytes: bytes("<project/>") },
    ]);
    expect([...included].sort()).toEqual(["a&b.xml","common/macros.xml","dir/entity.xml","shared/base.xml","sub/sibling.xml","tasks/deep/nested.xml","tasks/extra.xml"]);
  });
  it("does not resolve Ant imports in comments, CDATA, attributes, or with unresolved properties", () => {
    const included = antIncludedPaths([
      { path: "build.xml", bytes: bytes(['<project name="demo">','  <!-- <import file="commented.xml"/> -->','  <![CDATA[<import file="cdata.xml"/>]]>','  <?pi <import file="pi.xml"?>','  <echo message="<import file=&quot;attr.xml&quot;/>"/>','  <importfoo file="other.xml"/>','  <IMPORT file="upper.xml"/>','  <import file="${custom.dir}/prop.xml"/>','  <import file="/absolute.xml"/>','  <import file="../escape.xml"/>','  <import file="missing.xml"/>','  <import as="nofile"/>',"</project>"].join("\n")) },
      { path: "commented.xml", bytes: bytes("<project/>") },
      { path: "cdata.xml", bytes: bytes("<project/>") },
      { path: "pi.xml", bytes: bytes("<project/>") },
      { path: "attr.xml", bytes: bytes("<project/>") },
      { path: "other.xml", bytes: bytes("<project/>") },
      { path: "upper.xml", bytes: bytes("<project/>") },
      { path: "prop.xml", bytes: bytes("<project/>") },
      { path: "absolute.xml", bytes: bytes("<project/>") },
      { path: "escape.xml", bytes: bytes("<project/>") },
    ]);
    expect([...included]).toEqual([]);
  });
  it("resolves Ant imports through literal property and internal-entity definitions", () => {
    const build =
      `<?xml version="1.0"?>` +
      `<!DOCTYPE project [<!ENTITY root "tasks"><!ENTITY dir "&root;"><!ENTITY extdir SYSTEM "ext">]>` +
      `<project>` +
      `<!-- <property name="comment.dir" value="comment"/> -->` +
      `<property name="tasks.dir" value="tasks"/>` +
      `<property name="tasks.dir" value="other"/>` +
      `<property name="nested.dir" value="\${tasks.dir}/deep"/>` +
      `<property name="entity.dir" value="&root;/deep"/>` +
      `<property name="located.dir" location="located"/>` +
      `<property name="based.dir" value="\${basedir}/based"/>` +
      `<import file="\${tasks.dir}/extra.xml"/>` +
      `<include file="\${nested.dir}/nested.xml"/>` +
      `<import file="\${entity.dir}/nested.xml"/>` +
      `<import file="\${located.dir}/located.xml"/>` +
      `<import file="\${based.dir}/based.xml"/>` +
      `<import file="&dir;/entity.xml"/>` +
      `<import file="\${comment.dir}/comment.xml"/>` +
      `<import file="&extdir;/external.xml"/>` +
      `<import file="\${undefined.dir}/missing.xml"/>` +
      `</project>`;
    const files = [
      { path: "build.xml", bytes: bytes(build) },
      { path: "tasks/extra.xml", bytes: bytes("<project/>") },
      { path: "other/extra.xml", bytes: bytes("<project/>") },
      { path: "tasks/deep/nested.xml", bytes: bytes("<project/>") },
      { path: "located/located.xml", bytes: bytes("<project/>") },
      { path: "based/based.xml", bytes: bytes("<project/>") },
      { path: "tasks/entity.xml", bytes: bytes("<project/>") },
      { path: "comment/comment.xml", bytes: bytes("<project/>") },
      { path: "ext/external.xml", bytes: bytes("<project/>") },
      { path: "undefined.dir/missing.xml", bytes: bytes("<project/>") },
    ];
    expect([...antIncludedPaths(files)].sort()).toEqual([
      "based/based.xml",
      "located/located.xml",
      "tasks/deep/nested.xml",
      "tasks/entity.xml",
      "tasks/extra.xml",
    ]);
  });
  it("bounds Ant nested-entity expansion instead of allocating past the cap", () => {
    const big = "a".repeat(5000);
    const refs = "&big;".repeat(2000);
    const build =
      `<?xml version="1.0"?>` +
      `<!DOCTYPE project [<!ENTITY big "${big}"><!ENTITY huge "${refs}">` +
      `<!ENTITY root "tasks"><!ENTITY dir "&root;">]>` +
      `<project><import file="&huge;/evil.xml"/><import file="&dir;/ok.xml"/></project>`;
    const files = [
      { path: "build.xml", bytes: bytes(build) },
      { path: "tasks/ok.xml", bytes: bytes("<project/>") },
      { path: "evil.xml", bytes: bytes("<project/>") },
    ];
    expect([...antIncludedPaths(files)]).toEqual(["tasks/ok.xml"]);
  });
});
