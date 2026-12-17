import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { resolveUserCargoFmtArgs } from "../rust.ts";

const roots: string[] = [];

function workspace(members: Record<string, string>): { root: string; manifest: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-cargo-fmt-"));
  roots.push(root);
  const names = Object.keys(members);
  fs.writeFileSync(path.join(root, "Cargo.toml"), `[workspace]\nmembers = [${names.map((name) => JSON.stringify(name)).join(", ")}]\n`);
  for (const [name, manifest] of Object.entries(members)) {
    fs.mkdirSync(path.join(root, name), { recursive: true });
    fs.writeFileSync(path.join(root, name, "Cargo.toml"), manifest);
  }
  return { root, manifest: path.join(root, "Cargo.toml") };
}

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe("resolveUserCargoFmtArgs", () => {
  it("falls back to --all when one user member's package name cannot be read", () => {
    const { root, manifest } = workspace({
      a: '[package]\nname = "a"\nversion = "0.1.0"\n',
      b: '[ package ]\nname = "b"\nversion = "0.1.0"\n',
    });
    expect(resolveUserCargoFmtArgs(root, manifest)).toEqual(["fmt", "--all", "--", "--check"]);
  });

  it("still scopes to readable user members and ignores gen", () => {
    const { root, manifest } = workspace({
      a: '[package]\nname = "a"\nversion = "0.1.0"\n',
      b: '[package]\nname = "b"\nversion = "0.1.0"\n',
      gen: '[ package ]\nname = "gen"\nversion = "0.1.0"\n',
    });
    expect(resolveUserCargoFmtArgs(root, manifest)).toEqual(["fmt", "--check", "-p", "a", "-p", "b"]);
  });
});
