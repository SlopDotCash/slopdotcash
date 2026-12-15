import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeContractHash } from "../registry.ts";

describe("computeContractHash", () => {
  it("does not let one file's bytes spell the next file, or a missing file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-contract-hash-"));
    try {
      fs.writeFileSync(path.join(root, "a"), Buffer.from("x\0F:b\0y"));
      fs.writeFileSync(path.join(root, "b"), "y");
      const spelled = computeContractHash(root, ["a"]);
      fs.writeFileSync(path.join(root, "a"), "x");
      expect(computeContractHash(root, ["a", "b"])).not.toBe(spelled);

      fs.writeFileSync(path.join(root, "a"), "<missing>");
      expect(computeContractHash(root, ["a"])).not.toBe(computeContractHash(root, ["gone"]));
      expect(computeContractHash(root, ["a", "b"])).toBe(computeContractHash(root, ["b", "a"]));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
