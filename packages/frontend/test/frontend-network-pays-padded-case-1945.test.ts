// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
describe("paying network recorded padded or in capitals", () => {
  it("still pays when the recorded network is padded or capitalised", () => {
    expect(networkPays(" base-sepolia ")).toBe(true);
    expect(networkPays("BASE-SEPOLIA")).toBe(true);
  });
  it("still reads a canonical paying network as paying and an unknown one as not", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("unknown-network")).toBe(false);
    expect(networkPays("")).toBe(false);
    expect(networkPays("   ")).toBe(false);
  });
});
