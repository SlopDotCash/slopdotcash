import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { computeContractHash } from "../registry.ts";

const dirs: string[] = [];
function dir(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "contract-hash-"));
  dirs.push(root);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, name), content);
  return root;
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("computeContractHash framing", () => {
  it("does not collide one crafted file with two files", () => {
    const one = dir({ a: "x\0F:b\0y" });
    const two = dir({ a: "x", b: "y" });
    expect(computeContractHash(one, ["a"])).not.toBe(computeContractHash(two, ["a", "b"]));
  });
  it("distinguishes a missing file from the old missing marker as content", () => {
    const missing = dir({});
    const present = dir({ a: "<missing>" });
    expect(computeContractHash(missing, ["a"])).not.toBe(computeContractHash(present, ["a"]));
  });
  it("is stable for identical inputs and changes with content", () => {
    const a = dir({ a: "x" });
    const b = dir({ a: "x" });
    const c = dir({ a: "z" });
    expect(computeContractHash(a, ["a"])).toBe(computeContractHash(b, ["a"]));
    expect(computeContractHash(a, ["a"])).not.toBe(computeContractHash(c, ["a"]));
  });
});
