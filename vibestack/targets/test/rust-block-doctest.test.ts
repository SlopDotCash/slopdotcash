import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { workspaceHasDoctests } from "../rust.ts";
import { createTempTracker } from "./_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

function ownerWith(libRs: string): string {
  const dir = temps.makeTempDir("vs-rust-doctest-");
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "x"\nversion = "0.1.0"\nedition = "2021"\n');
  fs.writeFileSync(path.join(dir, "src", "lib.rs"), libRs);
  return dir;
}

describe("workspaceHasDoctests", () => {
  it("sees a doctest fenced in a block doc comment, outer or inner", () => {
    expect(workspaceHasDoctests(ownerWith("/**\n```\nlet x = 1;\n```\n*/\npub fn f() {}\n"))).toBe(true);
    expect(workspaceHasDoctests(ownerWith("/*!\n```\nlet x = 1;\n```\n*/\npub fn f() {}\n"))).toBe(true);
  });

  it("still sees line doc comments and ignores ordinary block comments", () => {
    expect(workspaceHasDoctests(ownerWith("/// ```\n/// let x = 1;\n/// ```\npub fn f() {}\n"))).toBe(true);
    expect(workspaceHasDoctests(ownerWith("/*\n```\nnot a doctest\n```\n*/\npub fn f() {}\n"))).toBe(false);
    expect(workspaceHasDoctests(ownerWith("/***\n```\nnot a doctest\n```\n*/\npub fn f() {}\n"))).toBe(false);
    expect(workspaceHasDoctests(ownerWith("/** Just words. */\npub fn f() {}\n"))).toBe(false);
  });
  it("follows Rust block-comment nesting", () => {
    expect(workspaceHasDoctests(ownerWith("/** outer /* inner */\n```\nlet x = 1;\n```\n*/\npub fn f() {}\n"))).toBe(true);
    expect(workspaceHasDoctests(ownerWith("/*! outer /* inner */ ``` let x = 1; ``` */\npub fn f() {}\n"))).toBe(true);
    expect(workspaceHasDoctests(ownerWith("/* note /**\n```\nnot a doctest\n```\n*/ still ordinary */\npub fn f() {}\n"))).toBe(false);
  });
});
