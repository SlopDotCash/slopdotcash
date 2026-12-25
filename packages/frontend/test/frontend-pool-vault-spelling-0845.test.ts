// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("paying vault free balance spelling", () => {
  it("matches a vault recorded with an uppercase hex prefix or padded network", () => {
    const free = payingVaultFreeMinor(
      [{ network: "base-mainnet", vault: "0xAbC123" }],
      [{ network: " base-mainnet ", vault: "0XaBc123", freeBalance: 42n }] as never,
      () => true,
    );
    expect(free).toBe(42n);
  });

  it("counts a respelled duplicate vault once and ignores other vaults", () => {
    const free = payingVaultFreeMinor(
      [{ network: "base-mainnet", vault: "0xAbC123" }],
      [
        { network: "base-mainnet", vault: "0xabc123", freeBalance: 42n },
        { network: "BASE-MAINNET", vault: " 0XABC123 ", freeBalance: 42n },
        { network: "base-mainnet", vault: "0xdef456", freeBalance: 7n },
      ] as never,
      () => true,
    );
    expect(free).toBe(42n);
  });
});
