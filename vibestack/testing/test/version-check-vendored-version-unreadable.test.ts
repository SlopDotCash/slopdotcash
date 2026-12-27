import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { detectProjectVibestack } from "../../version-check.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function vendoredProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-ver-vendored-version-"));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "vibestack", version: "0.1.0" }));
  fs.mkdirSync(path.join(dir, "vibestack"), { recursive: true });
  fs.writeFileSync(path.join(dir, "vibestack/spec.ts"), "export {};\n");
  return dir;
}

describe("vendored version detection", () => {
  it("falls back instead of throwing when VERSION cannot be read as a file", () => {
    const dir = vendoredProject();
    fs.mkdirSync(path.join(dir, "vibestack/VERSION"));
    expect(detectProjectVibestack(dir)).toMatchObject({ mode: "vendored", version: "0.1.0" });
  });

  it("still reads a readable VERSION file", () => {
    const dir = vendoredProject();
    fs.writeFileSync(path.join(dir, "vibestack/VERSION"), "0.2.0\n");
    expect(detectProjectVibestack(dir)).toMatchObject({ mode: "vendored", version: "0.2.0" });
  });
});
