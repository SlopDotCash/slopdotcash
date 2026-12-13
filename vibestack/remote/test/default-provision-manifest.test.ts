import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { defaultProvision } from "../client.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-provision-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function project(name: string, files: Record<string, string>): string {
  const dir = path.join(root, name);
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}

describe("defaultProvision", () => {
  it("reads a malformed or non-object manifest as declaring nothing", () => {
    expect(defaultProvision(project("broken", { "package.json": "{not json", "packages/vibestack/src/spec.ts": "" })))
      .toEqual(["node packages/vibestack/src/spec.ts doctor --install"]);
    expect(defaultProvision(project("array", { "package.json": "[1,2]" }))).toEqual([]);
    expect(defaultProvision(project("plain", { "package.json": JSON.stringify({ devDependencies: { vibestack: "^1.0.0" } }) })))
      .toEqual(["pnpm exec vibestack doctor --install"]);
  });
});
