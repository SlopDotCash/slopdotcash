// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
import { prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("network recording spelling", () => {
  it("reads a padded network the same as an ordinary one", () => {
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays(" Solana-Devnet ")).toBe(networkPays("solana-devnet"));
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
    expect(networkPays(" nowhere ")).toBe(false);
  });

  it("reviews a padded prize network the same as an ordinary one", () => {
    expect(prizeReviewed(" Base-Mainnet ")).toBe(prizeReviewed("base-mainnet"));
    expect(prizeReviewed(" Solana-Mainnet ")).toBe(prizeReviewed("solana-mainnet"));
    expect(prizeReviewed(" nowhere ")).toBe(false);
  });
});
