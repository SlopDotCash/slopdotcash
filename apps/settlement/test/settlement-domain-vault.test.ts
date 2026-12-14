// spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
import { describe, expect, it } from "vitest";
import { domainSeparator, walletTypedData } from "../src/chain/evm/typedData.ts";

const vault = "0x0000000000000000000000000000000000000001";

describe("escrow domain", () => {
  it("refuses a zero or malformed vault as the verifying contract", () => {
    expect(() => domainSeparator({ chainId: 8453n, vault: "0x0000000000000000000000000000000000000000" })).toThrow("Invalid escrow domain");
    expect(() => walletTypedData({ chainId: 8453n, vault: "0xzz" }, { primaryType: "T", fields: [], values: {} })).toThrow("Invalid escrow domain");
    expect(domainSeparator({ chainId: 8453n, vault })).toMatch(/^0x[0-9a-f]{64}$/u);
  });
});
