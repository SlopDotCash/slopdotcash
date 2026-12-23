// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
describe("paying network recording spelling", () => {
  it("pays a padded network the same as an ordinary one", () => {
    expect(networkPays(" Base_Sepolia ")).toBe(networkPays("base-sepolia"));
    expect(networkPays(" Base_Sepolia ")).toBe(true);
    expect(networkPays("Solana Devnet")).toBe(true);
    expect(networkPays(" Base Mainnet ")).toBe(networkPays("base-mainnet"));
  });
  it("still reads an ordinary network as before", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("nowhere")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
