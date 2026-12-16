// spec/frontend/profile.md, "Money received sums the contributor's USD earnings"
import { describe, expect, it } from "vitest";
import { moneyReceived } from "../src/screens/profiles/profile.ts";

describe("profile money received", () => {
  it("counts a vault payment whose EVM asset address uses an uppercase 0X prefix", () => {
    const payment = {
      network: "base",
      assetAddress: "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913",
      assetDecimals: 6,
      netBase: "5000000",
    };
    const total = moneyReceived({
      tier: "production",
      cycles: [],
      direct: [],
      vault: [payment as never],
    });
    expect(total).toBe(5_000_000n);
  });
});
