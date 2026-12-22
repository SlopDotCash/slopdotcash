// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { wayKey } from "../src/wallets/fee/feeCalls.ts";

describe("fee way key recording spelling", () => {
  it("keys a padded or capitalised way the same as an ordinary one", () => {
    expect(wayKey({ network: " Base-Mainnet ", token: " 0XAB12 " })).toBe("base-mainnet:0xab12");
    expect(wayKey({ network: "base-mainnet", token: "0xab12" })).toBe("base-mainnet:0xab12");
  });

  it("still keys a different network or token differently", () => {
    expect(wayKey({ network: "solana-mainnet", token: "0xab12" })).not.toBe(wayKey({ network: "base-mainnet", token: "0xab12" }));
    expect(wayKey({ network: "base-mainnet", token: "0xcd34" })).not.toBe(wayKey({ network: "base-mainnet", token: "0xab12" }));
  });
});
