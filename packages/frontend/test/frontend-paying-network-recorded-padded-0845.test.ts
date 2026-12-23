// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("paying network recording spelling", () => {
  it("names a padded paying network the same as an ordinary one", () => {
    expect(networkPays(" Base_Sepolia ")).toBe(networkPays("base-sepolia"));
    expect(networkPays("BASE SEPOLIA")).toBe(true);
    expect(networkPays(" Solana_Devnet ")).toBe(networkPays("solana-devnet"));
  });

  it("still names an ordinary paying network as before", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("mystery-mainnet")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
