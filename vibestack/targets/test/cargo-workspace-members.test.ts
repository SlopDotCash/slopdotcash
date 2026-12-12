import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cargoPatternMatches, cargoWorkspaceMemberDirs, expandCargoWorkspacePattern } from "../../config.ts";
import { isGenInWorkspace, parseWorkspaceMemberDirs } from "../../gen/rust.ts";

const roots: string[] = [];

function workspace(members: string[], exclude: string[] = [], extra = ""): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-cargo-members-"));
  roots.push(root);
  const crate = (rel: string) => {
    fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
    fs.writeFileSync(path.join(root, rel, "Cargo.toml"), `[package]\nname = "${rel.replace(/[^a-z0-9]+/gi, "-")}"\nversion = "0.1.0"\nedition = "2021"\n`);
    fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "");
  };
  for (const rel of [
    "crates/foo-a", "crates/foo-b", "crates/bar", "crates/{foo-a,bar}",
    "libs/x/inner", "libs/y/inner", "deep/a/b/crate1", "deep/a/crate2",
    "q/a1", "q/a2", "q/b1", "gen", "plain", ".hidden-crate",
  ]) crate(rel);
  fs.mkdirSync(path.join(root, "crates", "notcrate"), { recursive: true });
  const list = (values: string[]) => values.map((value) => JSON.stringify(value)).join(", ");
  fs.writeFileSync(
    path.join(root, "Cargo.toml"),
    `[workspace]\n${extra}members = [${list(members)}]\n${exclude.length ? `exclude = [${list(exclude)}]\n` : ""}`,
  );
  return root;
}

const memberDirs = (root: string) =>
  parseWorkspaceMemberDirs(root, path.join(root, "Cargo.toml")).map((dir) => path.relative(root, dir)).sort();
const configDirs = (root: string) => [...cargoWorkspaceMemberDirs(root)].sort();

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("cargo workspace member globs", () => {
  it("expands partial-segment, nested, recursive, ? and character-class patterns the way cargo does", () => {
    expect(memberDirs(workspace(["crates/foo*"]))).toEqual(["crates/foo-a", "crates/foo-b"]);
    expect(memberDirs(workspace(["libs/*/inner"]))).toEqual(["libs/x/inner", "libs/y/inner"]);
    expect(memberDirs(workspace(["deep/**/crate*"]))).toEqual(["deep/a/b/crate1", "deep/a/crate2"]);
    expect(memberDirs(workspace(["q/a?"]))).toEqual(["q/a1", "q/a2"]);
    expect(memberDirs(workspace(["q/[ab]1"]))).toEqual(["q/a1", "q/b1"]);
    expect(memberDirs(workspace(["q/[!a]1"]))).toEqual(["q/b1"]);
    expect(configDirs(workspace(["crates/foo*", "libs/*/inner", "q/a?"]))).toEqual([
      "crates/foo-a", "crates/foo-b", "libs/x/inner", "libs/y/inner", "q/a1", "q/a2",
    ]);
  });

  it("treats braces as a literal directory name and ** inside a segment as no pattern at all", () => {
    expect(memberDirs(workspace(["crates/{foo-a,bar}"]))).toEqual(["crates/{foo-a,bar}"]);
    expect(memberDirs(workspace(["crates/foo**"]))).toEqual([]);
    expect(cargoPatternMatches("deep/**", "deep")).toBe(false);
    expect(cargoPatternMatches("**/gen", "gen")).toBe(true);
  });

  it("matches a hidden member with *", () => {
    expect(memberDirs(workspace(["*"], ["crates", "deep", "libs", "q"]))).toEqual([".hidden-crate", "gen", "plain"]);
  });

  it("reads exclude as literal subtrees for glob members only, never as a glob", () => {
    expect(memberDirs(workspace(["crates/*"], ["crates/foo-a"]))).toEqual(["crates/bar", "crates/foo-b", "crates/{foo-a,bar}"]);
    expect(memberDirs(workspace(["crates/*"], ["crates"]))).toEqual([]);
    expect(memberDirs(workspace(["crates/*"], ["crates/foo-*"]))).toEqual([
      "crates/bar", "crates/foo-a", "crates/foo-b", "crates/{foo-a,bar}",
    ]);
    expect(memberDirs(workspace(["plain"], ["plain"]))).toEqual(["plain"]);
    expect(configDirs(workspace(["plain"], ["plain"]))).toEqual(["plain"]);
  });

  it("does not read default-members as members", () => {
    const root = workspace(["plain"], [], 'default-members = ["crates/bar"]\n');
    expect(memberDirs(root)).toEqual(["plain"]);
  });

  it("knows gen is a member under a glob that names it, unless a literal exclude removes it", () => {
    const genIn = (members: string[], exclude: string[] = []) => {
      const root = workspace(members, exclude);
      return isGenInWorkspace(root, path.join(root, "Cargo.toml"));
    };
    expect(genIn(["g*"])).toBe(true);
    expect(genIn(["*"], ["gen"])).toBe(false);
    expect(genIn(["gen"], ["gen"])).toBe(true);
    expect(genIn(["crates/*"])).toBe(false);
  });

  it("keeps members outside the workspace root reachable via a leading ..", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-cargo-parent-"));
    roots.push(parent);
    const root = path.join(parent, "ws");
    const crate = (abs: string, name: string) => {
      fs.mkdirSync(path.join(abs, "src"), { recursive: true });
      fs.writeFileSync(path.join(abs, "Cargo.toml"), `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n`);
      fs.writeFileSync(path.join(abs, "src", "lib.rs"), "");
    };
    crate(path.join(parent, "child2"), "child2");
    crate(path.join(parent, "sib", "keep"), "keep");
    crate(path.join(parent, "sib", "skip"), "skip");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(
      path.join(root, "Cargo.toml"),
      '[workspace]\nmembers = ["../child2", "../sib/*"]\nexclude = ["../sib/skip"]\n',
    );
    expect(expandCargoWorkspacePattern(root, "../sib/*")).toEqual(["../sib/keep", "../sib/skip"]);
    expect(memberDirs(root)).toEqual(["../child2", "../sib/keep"]);
    expect(configDirs(root)).toEqual(["../child2", "../sib/keep"]);
    expect(cargoPatternMatches("../child2", "../child2")).toBe(true);
    expect(cargoPatternMatches("crates/../gen", "gen")).toBe(true);
  });

  it("expands a pattern naming a symlinked member directory", () => {
    const root = workspace(["crates/link*"]);
    fs.symlinkSync(path.join(root, "plain"), path.join(root, "crates", "linkplain"), "dir");
    expect(expandCargoWorkspacePattern(root, "crates/link*")).toEqual(["crates/linkplain"]);
    expect(memberDirs(root)).toEqual(["crates/linkplain"]);
  });
});
