// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("networkPays", () => {
  it("reads a recorded network with capitals or surrounding space as that network", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays("BASE-SEPOLIA")).toBe(true);
    expect(networkPays(" Ethereum-Sepolia ")).toBe(networkPays("ethereum-sepolia"));
  });

  it("still refuses a name that is no network", () => {
    expect(networkPays(" base ")).toBe(false);
    expect(networkPays("toString")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
