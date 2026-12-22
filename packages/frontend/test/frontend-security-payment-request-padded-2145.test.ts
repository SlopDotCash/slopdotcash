// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { describe, expect, it } from "vitest";
import { hasSolanaPlan, ownerRequestOf, requestSymbol, transferAmount } from "../src/screens/security/payments/request.ts";

const request = (padded: boolean) => padded
  ? { network: " Base-Mainnet ", asset: { address: " 0x0000000000000000000000000000000000000001 ", decimals: 6, symbol: " abc " } }
  : { network: "base-mainnet", asset: { address: "0x0000000000000000000000000000000000000001", decimals: 6, symbol: "abc" } };

describe("security payment request recording spelling", () => {
  it("reads a padded request the same as an ordinary one", () => {
    expect(ownerRequestOf(request(true))).toEqual(ownerRequestOf(request(false)));
    expect(hasSolanaPlan(request(true))).toBe(hasSolanaPlan(request(false)));
    expect(requestSymbol(request(true) as never)).toBe(requestSymbol(request(false) as never));
    expect(requestSymbol(request(true) as never)).not.toContain(" ");
    expect(transferAmount(request(true) as never, { amountBase: " 1500000 " } as never)).toBe(transferAmount(request(false) as never, { amountBase: "1500000" } as never));
  });

  it("still carries no request for an unknown network", () => {
    expect(ownerRequestOf({ ...request(true), network: " Bogus " })).toBeUndefined();
  });
});
