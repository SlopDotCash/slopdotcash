// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("paying network recording spelling", () => {
  it("reads a padded paying network the same as an ordinary one", () => {
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
    expect(networkPays(" Solana-Mainnet ")).toBe(networkPays("solana-mainnet"));
    expect(networkPays(" Robinhood-Mainnet ")).toBe(networkPays("robinhood-mainnet"));
    expect(networkPays(" Base-Sepolia ")).toBe(networkPays("base-sepolia"));
    expect(networkPays(" not-a-network ")).toBe(false);
  });
});
