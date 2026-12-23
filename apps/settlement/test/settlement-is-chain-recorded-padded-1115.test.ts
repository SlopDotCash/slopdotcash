// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { isChain } from "../src/kernels/networks.ts";
describe("chain recording spelling", () => {
  it("recognises a padded chain the same as an ordinary one", () => {
    expect(isChain(" Base ")).toBe(true);
    expect(isChain("SOLANA")).toBe(true);
    expect(isChain(" Ethereum ")).toBe(isChain("ethereum"));
    expect(isChain(" Robinhood ")).toBe(true);
  });
  it("still reads an ordinary chain as before", () => {
    expect(isChain("base")).toBe(true);
    expect(isChain("solana")).toBe(true);
    expect(isChain("polygon")).toBe(false);
    expect(isChain("base-mainnet")).toBe(false);
    expect(isChain("")).toBe(false);
  });
});
