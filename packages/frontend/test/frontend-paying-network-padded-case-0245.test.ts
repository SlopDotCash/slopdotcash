// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("paying network recorded padded or in another case", () => {
  it("still pays on its own network", () => {
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays(" BASE-MAINNET ")).toBe(networkPays("base-mainnet"));
  });

  it("pays nothing for a blank or unknown network", () => {
    expect(networkPays(" ")).toBe(false);
    expect(networkPays("nowhere-mainnet")).toBe(false);
  });
});
