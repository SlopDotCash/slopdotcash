// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const VAULT = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const pays = () => true;

describe("paying vault free balance", () => {
  it("matches a recorded vault written with an uppercase 0X prefix", () => {
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: "0X4F891B8C3D3FAB9150FCDC94176B96863CD02899" }],
        [{ network: "base-mainnet", vault: VAULT, freeBalance: 600_000_000n }],
        pays,
      ),
    ).toBe(600_000_000n);
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: VAULT }],
        [{ network: "base-mainnet", vault: "0X4F891B8C3D3FAB9150FCDC94176B96863CD02899", freeBalance: 600_000_000n }],
        pays,
      ),
    ).toBe(600_000_000n);
  });

  it("keeps a non-EVM vault address case-sensitive", () => {
    expect(
      payingVaultFreeMinor(
        [{ network: "solana-mainnet", vault: "AbC" }],
        [{ network: "solana-mainnet", vault: "abc", freeBalance: 600_000_000n }],
        pays,
      ),
    ).toBeUndefined();
  });
});
