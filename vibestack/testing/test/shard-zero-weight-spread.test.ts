import os from "node:os";
import { describe, expect, it } from "vitest";
import { assignProofShard } from "../../commands.ts";

function spec(name: string, rules = 0): never {
  return { name, file: `spec/${name}.md`, rules: Array.from({ length: rules }, () => ({})), imports: [], qnt: "" } as never;
}

describe("proof shard assignment", () => {
  it("spreads zero-weight specs instead of putting them all on the first shard", () => {
    const specs = ["a", "b", "c", "d", "e", "f"].map((name) => spec(name));
    const shards = [1, 2, 3].map((shard) => assignProofShard(specs, os.tmpdir(), shard, 3).modules);
    expect(shards.map((modules) => modules.length)).toEqual([2, 2, 2]);
    expect(shards.flat().sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("keeps a heavier spec ahead of lighter work", () => {
    const specs = [spec("heavy", 10), spec("light", 1), spec("zero-a"), spec("zero-b")];
    expect(assignProofShard(specs, os.tmpdir(), 1, 2).modules).toEqual(["heavy"]);
    expect(assignProofShard(specs, os.tmpdir(), 2, 2).modules).toEqual(["light", "zero-a", "zero-b"]);
  });
});
