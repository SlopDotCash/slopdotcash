// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("paying network recording spelling", () => {
  it("names a padded paying network the same as an ordinary one", () => {
    expect(networkPays(" Base-Sepolia ")).toBe(networkPays("base-sepolia"));
    expect(networkPays("base_sepolia")).toBe(true);
    expect(networkPays(" SOLANA-DEVNET ")).toBe(true);
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
  });

  it("still names an ordinary paying network as before", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("unknown-mainnet")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
