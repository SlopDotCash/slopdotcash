// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const pays = () => true;

describe("paying vault address case", () => {
  it("counts a paying vault spelled with an uppercase 0X prefix (spec/settlement/monthPledges.md, \"Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open\")", () => {
    const vault = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0X4F891b8c3d3fab9150fcdc94176b96863cd02899" }], [{ network: "base-mainnet", vault, freeBalance: 600_000_000n }], pays)).toBe(600_000_000n);
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault }], [{ network: "base-mainnet", vault: "0X4F891b8c3d3fab9150fcdc94176b96863cd02899", freeBalance: 600_000_000n }], pays)).toBe(600_000_000n);
  });

  it("keeps non-EVM vault addresses case-sensitive (spec/frontend/projections.md, \"Pool funding is Funded, Withdrawn or points only\")", () => {
    expect(payingVaultFreeMinor([{ network: "solana-mainnet", vault: "VaultCaseSensitive111" }], [{ network: "solana-mainnet", vault: "vaultcasesensitive111", freeBalance: 600_000_000n }], pays)).toBeUndefined();
  });
});
