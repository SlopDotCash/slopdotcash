// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

describe("prize chain cache key", () => {
  it("keys a padded prize vault as the same cache entry", () => {
    expect(prizeChainKey(" base ", " 0xABC ")).toBe(prizeChainKey("base", "0xabc"));
    expect(prizeChainKey("base", "0xabc")).toBe("https://prize-chain.invalid/base/0xabc");
    expect(prizeChainKey(" base ", " 0xDEF ")).not.toBe(prizeChainKey("base", "0xabc"));
  });
});
