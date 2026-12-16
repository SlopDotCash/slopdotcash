// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { familyOf } from "../src/workers/attester.classes.ts";
describe("attester network case", () => {
  it("a payment network in another case still names its family", () => {
    expect(familyOf({ PAYMENT_NETWORK: "Solana-Mainnet" } as never)).toBe("solana");
    expect(familyOf({ PAYMENT_NETWORK: " BASE-MAINNET " } as never)).toBe("evm");
  });
  it("an unknown network still names no family", () => {
    expect(familyOf({ PAYMENT_NETWORK: "nowhere" } as never)).toBeUndefined();
    expect(familyOf({} as never)).toBeUndefined();
  });
});
