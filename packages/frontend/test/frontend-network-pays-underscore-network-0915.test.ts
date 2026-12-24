import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("a paying network recorded with underscores or spaces", () => {
  it("still pays on its own network", () => {
    expect(networkPays("base_sepolia")).toBe(true);
    expect(networkPays("Base Sepolia")).toBe(true);
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays("unknown_network")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
