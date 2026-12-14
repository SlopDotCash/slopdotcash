import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeContractHash } from "../registry.ts";

describe("contract file path canonicalisation", () => {
  it("hashes every spelling of one file as that file, and refuses a path naming the root", () => {
    const root = mkdtempSync(join(tmpdir(), "registry-canonical-"));
    try {
      mkdirSync(join(root, "a"), { recursive: true });
      writeFileSync(join(root, "a", "b.ts"), "export {};");
      const plain = computeContractHash(root, ["a/b.ts"]);
      expect(computeContractHash(root, ["a/./b.ts", "a//b.ts", "a/x/../b.ts"])).toBe(plain);
      expect(() => computeContractHash(root, ["a/.."])).toThrow(/must not name a directory/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
