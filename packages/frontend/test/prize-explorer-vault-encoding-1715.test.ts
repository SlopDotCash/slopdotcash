// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize explorer link", () => {
  it("keeps a spaced EVM vault address in one path segment", () => {
    expect(prizeExplorer("base-mainnet", " 0xabc/def ")).toBe("https://basescan.org/address/0xabc%2Fdef");
  });
  it("still links an ordinary vault address as before", () => {
    expect(prizeExplorer("base-mainnet", `0x${"ab".repeat(20)}`)).toBe(`https://basescan.org/address/0x${"ab".repeat(20)}`);
  });
});
