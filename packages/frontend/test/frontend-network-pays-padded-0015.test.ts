// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
describe("deployment recorded with a padded or capitalised network", () => {
  it("still counts as paying on a paying network", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays("BASE-SEPOLIA")).toBe(true);
    expect(networkPays("\tbase-sepolia\n")).toBe(true);
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
  });
  it("still does not pay on an unknown or blank network", () => {
    expect(networkPays(" nowhere ")).toBe(false);
    expect(networkPays("")).toBe(false);
    expect(networkPays("   ")).toBe(false);
  });
});
