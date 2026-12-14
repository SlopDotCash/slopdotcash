// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("a recorded network pays only under its exact settlement key", () => {
  it("pays for an exact network key", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("solana-devnet")).toBe(true);
  });

  it("refuses a padded name that every settlement path refuses", () => {
    expect(networkPays(" base-sepolia ")).toBe(false);
    expect(networkPays("\tsolana-devnet\n")).toBe(false);
    expect(networkPays(" __proto__ ")).toBe(false);
    expect(networkPays("not-a-network")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
