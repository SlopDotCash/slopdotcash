// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { prizeExplorer } from "../src/screens/prizes/text.ts";

describe("prize explorer vault", () => {
  it("a vault carrying a path stays one address segment", () => {
    expect(prizeExplorer("base-mainnet", "../token/0xabc")).toContain("/address/..%2Ftoken%2F0xabc");
    expect(prizeExplorer("robinhood-mainnet", "0xabc?x=1")).toContain("/address/0xabc%3Fx%3D1");
  });
  it("a plain vault still links", () => {
    expect(prizeExplorer("base-mainnet", "0xabc")).toMatch(/\/address\/0xabc$/u);
  });
});
