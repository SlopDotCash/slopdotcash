import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("networks recorded in capitals or with underscores", () => {
  it("still names the label of the network", () => {
    expect(networkLabel("Base_Mainnet")).toBe("Base");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("ethereum")).toBe("Ethereum");
    expect(networkLabel("Polygon")).toBe("Polygon");
  });
});
