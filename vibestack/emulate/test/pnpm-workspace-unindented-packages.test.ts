import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { readPnpmWorkspaceDirs } from "../registry.ts";

const tempDirs: string[] = [];
function workspace(yaml: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pnpm-ws-"));
  tempDirs.push(root);
  for (const dir of ["apps/a", "apps/skip", "packages/b"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, "package.json"), "{}");
  }
  fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), yaml);
  return root;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("pnpm-workspace packages in unindented or flow form", () => {
  it("reads a block sequence at the key's own indentation", () => {
    const root = workspace("packages:\n- 'apps/*'\n- '!apps/skip'\n- 'packages/*'\n");
    expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/a", "packages/b"]);
  });

  it("reads a flow sequence on the packages line", () => {
    const root = workspace('packages: ["apps/*", "!apps/skip", "packages/*"]\n');
    expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/a", "packages/b"]);
  });

  it("still reads the indented block sequence", () => {
    const root = workspace("packages:\n  - 'apps/*'\n  - 'packages/*'\n");
    expect(readPnpmWorkspaceDirs(root)).toEqual(["apps/a", "apps/skip", "packages/b"]);
  });
});
