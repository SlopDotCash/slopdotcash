// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { describe, expect, it } from "vitest";
import { type EvmBindingTerms, expectedEvmBinding } from "../src/wallets/core/bindingPlan.ts";

const terms = (domainName: string): EvmBindingTerms => ({
  chainId: 8453n,
  vault: "0x00000000000000000000000000000000000000ce",
  actorId: "123",
  destination: "0x00000000000000000000000000000000000000a1",
  expectedVersion: "1",
  claimDigest: `0x${"5".repeat(64)}`,
  expiresAt: "1800000000",
  domainName,
});

describe("expectedEvmBinding domain name", () => {
  it("builds the escrow and prize domains only under their own names", () => {
    expect(expectedEvmBinding(terms("SlopProjectEscrow"))).toBeDefined();
    expect(expectedEvmBinding(terms("SlopPrizeVault"))).toBeDefined();
  });

  it("refuses a domain name that is neither escrow nor prize instead of reading it as escrow", () => {
    for (const domainName of ["SlopOtherVault", "", "slopprojectescrow", "SlopProjectEscrow "]) {
      expect(expectedEvmBinding(terms(domainName))).toBeUndefined();
    }
  });
});
