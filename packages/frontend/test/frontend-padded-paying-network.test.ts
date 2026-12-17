import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";
describe("padded paying network", () => {
  it("a paying network reads through case and surrounding space", () => {
    expect(networkPays(" Base-Sepolia ")).toBe(networkPays("base-sepolia"));
    expect(networkPays(" Base-Sepolia ")).toBe(true);
    expect(networkPays("unknown-network")).toBe(false);
  });
});
