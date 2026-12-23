// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";
type Vaults = Parameters<typeof payingVaultFreeMinor>[1];
const deployments = [{ network: "base-sepolia", vault: "0xAbC" }];
const networkPays = (network: string): boolean => network === "base-sepolia";
const freeOf = (vaults: Vaults) => payingVaultFreeMinor(deployments, vaults, networkPays);
describe("paying vault recording spelling", () => {
  it("names a padded vault recording the same as an ordinary one", () => {
    const ordinary = freeOf([{ network: "base-sepolia", vault: "0xabc", freeBalance: 300n }] as unknown as Vaults);
    const padded = freeOf([{ network: " Base_Sepolia ", vault: " 0XABC ", freeBalance: 300n }] as unknown as Vaults);
    expect(padded).toBe(ordinary);
    expect(padded).toBe(300n);
    const duplicate = freeOf([
      { network: "base-sepolia", vault: "0xabc", freeBalance: 300n },
      { network: " Base Sepolia ", vault: " 0XABC ", freeBalance: 300n },
    ] as unknown as Vaults);
    expect(duplicate).toBe(300n);
  });
  it("still names an ordinary vault recording as before", () => {
    expect(freeOf([{ network: "solana-devnet", vault: "0xabc", freeBalance: 300n }] as unknown as Vaults)).toBeUndefined();
    expect(freeOf([{ network: "base-sepolia", vault: "0xdef", freeBalance: 300n }] as unknown as Vaults)).toBeUndefined();
    expect(freeOf([])).toBeUndefined();
    expect(freeOf(undefined)).toBeUndefined();
  });
});
