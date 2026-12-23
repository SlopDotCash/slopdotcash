// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { chainFamily, type Chain } from "../src/kernels/networks.ts";
const familyOf = (chain: string) => chainFamily(chain as Chain);
describe("chain family recording spelling", () => {
  it("reads a padded chain the same as an ordinary one", () => {
    expect(familyOf(" Solana ")).toBe("solana");
    expect(familyOf("SOLANA")).toBe("solana");
    expect(familyOf(" Base ")).toBe("evm");
    expect(familyOf(" Ethereum ")).toBe(familyOf("ethereum"));
  });
  it("still reads an ordinary chain as before", () => {
    expect(familyOf("solana")).toBe("solana");
    expect(familyOf("base")).toBe("evm");
    expect(familyOf("robinhood")).toBe("evm");
  });
});
