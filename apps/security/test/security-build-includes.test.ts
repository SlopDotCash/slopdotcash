// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths, gypIncludedPaths, taskfileIncludedPaths } from "../src/scanner/inspect/includes.ts";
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
  it("resolves Taskfile includes in string, object, flow and directory forms transitively", () => {
    const included = taskfileIncludedPaths([
      {
        path: "Taskfile.yml",
        bytes: bytes(
          [
            "version: '3'",
            "includes:",
            "  docs: ./documentation # will look for ./documentation/Taskfile.yml",
            "  docker: './DockerTasks.yml'",
            "  api:",
            "    taskfile: ./services/api/tasks.yml",
            "    dir: ./services/api",
            '  lib: {taskfile: "./libs/lib.yaml", dir: ./libs}',
            "  remote: https://example.com/Taskfile.yml",
            "  os: ./Taskfile_{{OS}}.yml",
            "  # ghost: ./ghost.yml",
            "tasks:",
            "  build:",
            "    cmds: [echo ok]",
          ].join("\n"),
        ),
      },
      {
        path: "documentation/Taskfile.yml",
        bytes: bytes(["version: '3'", "includes:", "  shared: ../shared/Utils.yml", "tasks: {}"].join("\n")),
      },
      {
        path: "DockerTasks.yml",
        bytes: bytes(["version: '3'", "includes:", "  ci: ./ci/ci.yml", "tasks: {}"].join("\n")),
      },
      { path: "services/api/tasks.yml", bytes: bytes("version: '3'\n") },
      { path: "libs/lib.yaml", bytes: bytes("version: '3'\n") },
      { path: "shared/Utils.yml", bytes: bytes("version: '3'\n") },
      { path: "ci/ci.yml", bytes: bytes("version: '3'\n") },
      { path: "ghost.yml", bytes: bytes("version: '3'\n") },
    ]);
    expect([...included].sort()).toEqual([
      "DockerTasks.yml",
      "ci/ci.yml",
      "documentation/Taskfile.yml",
      "libs/lib.yaml",
      "services/api/tasks.yml",
      "shared/Utils.yml",
    ]);
  });
  it("does not resolve Taskfile includes nested outside the top-level includes map", () => {
    const included = taskfileIncludedPaths([
      {
        path: "Taskfile.yml",
        bytes: bytes(
          [
            "version: '3'",
            "x-includes:",
            "  ghost: ./ghost.yml",
            "includes:",
            "  api:",
            "    vars:",
            "      taskfile: ./vars.yml",
            "    dir: ./api",
            "tasks:",
            "  build:",
            "    cmds:",
            "      - echo includes: ./nested.yml",
          ].join("\n"),
        ),
      },
      { path: "ghost.yml", bytes: bytes("version: '3'\n") },
      { path: "vars.yml", bytes: bytes("version: '3'\n") },
      { path: "nested.yml", bytes: bytes("version: '3'\n") },
    ]);
    expect([...included]).toEqual([]);
  });
  it("classifies Taskfiles and follows root, quoted, escaped, and flow-map includes", () => {
    expect(surfacesOf("Taskfile.yml")).toContain("installScripts");
    expect(surfacesOf("vendor/pkg/taskfile.yaml")).toContain("installScripts");
    expect(surfacesOf("Taskfile.dist.yml")).toContain("installScripts");
    const root = taskfileIncludedPaths([
      { path: "sub/Taskfile.yml", bytes: bytes("includes:\n  root: ..\n  ci: ../ci.yml\n") },
      { path: "ci.yml", bytes: bytes("includes:\n  main: .\n") },
      { path: "Taskfile.yml", bytes: bytes("version: '3'\n") },
    ]);
    expect([...root].sort()).toEqual(["Taskfile.yml", "ci.yml"]);
    const quoted = taskfileIncludedPaths([
      {
        path: "Taskfile.yml",
        bytes: bytes(
          [
            "includes:",
            '  "app:build": ./evil.yml',
            '  hex: "./\\x65vil2.yml"',
            '  uni: "./\\u0062ad.yml"',
            '  big: "./\\U00000063.yml"',
          ].join("\n"),
        ),
      },
      { path: "evil.yml", bytes: bytes("") },
      { path: "evil2.yml", bytes: bytes("") },
      { path: "bad.yml", bytes: bytes("") },
      { path: "c.yml", bytes: bytes("") },
    ]);
    expect([...quoted].sort()).toEqual(["bad.yml", "c.yml", "evil.yml", "evil2.yml"]);
    const flow = taskfileIncludedPaths([
      {
        path: "Taskfile.yml",
        bytes: bytes(
          [
            "includes:",
            "  api: {",
            "    taskfile: ./evil.yml,",
            "    dir: ./api,",
            "  }",
            "  web: {vars: {taskfile: ./decoy.yml}, taskfile: ./web.yml}",
          ].join("\n"),
        ),
      },
      { path: "evil.yml", bytes: bytes("") },
      { path: "web.yml", bytes: bytes("") },
      { path: "decoy.yml", bytes: bytes("") },
    ]);
    expect([...flow].sort()).toEqual(["evil.yml", "web.yml"]);
    const topFlow = taskfileIncludedPaths([
      {
        path: "Taskfile.yml",
        bytes: bytes("includes: {docs: ./documentation, api: {taskfile: ./api.yml, vars: {taskfile: ./decoy.yml}}}\n"),
      },
      { path: "documentation/Taskfile.yml", bytes: bytes("") },
      { path: "api.yml", bytes: bytes("") },
      { path: "decoy.yml", bytes: bytes("") },
    ]);
    expect([...topFlow].sort()).toEqual(["api.yml", "documentation/Taskfile.yml"]);
  });
});
