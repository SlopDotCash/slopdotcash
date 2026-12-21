// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const vaults = [{ network: "base-mainnet", vault: "0xabcdef", freeBalance: 5n }];

describe("paying vault free balance", () => {
  it("matches a recorded vault written with an uppercase 0X prefix", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0XABCDEF" }], vaults, () => true)).toBe(5n);
  });
  it("still matches an ordinary lowercase vault", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabcdef" }], vaults, () => true)).toBe(5n);
  });
});
