import { describe, expect, it } from "vitest";
import { planOf } from "../src/wallets/owner/ownerPlans.schema.ts";

const plan = (from: string, data: string) => JSON.stringify({
  kind: "evmCall", from, chainId: "0x2105", to: `0x${"Cd".repeat(20)}`, data, value: "0x0",
});

describe("planOf", () => {
  it("recovers a plan saved with checksummed addresses and upper-case data", () => {
    const recovered = planOf(plan(`0x${"Ab".repeat(20)}`, "0xAB12"));
    expect(recovered?.kind).toBe("evmCall");
  });
  it("still recovers lower case and refuses non-hex", () => {
    expect(planOf(plan(`0x${"ab".repeat(20)}`, "0xab12"))?.kind).toBe("evmCall");
    expect(planOf(plan(`0x${"zz".repeat(20)}`, "0xab12"))).toBeUndefined();
  });
});
