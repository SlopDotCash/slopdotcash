// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";
const vault = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const pays = (network: string) => network === "base-mainnet";
const freeOf = (deployments: unknown, vaults: unknown) =>
  payingVaultFreeMinor(deployments as Parameters<typeof payingVaultFreeMinor>[0], vaults as Parameters<typeof payingVaultFreeMinor>[1], pays);
describe("paying vault free balance recording spelling", () => {
  it("counts a padded vault the same as an ordinary one", () => {
    expect(freeOf([{ network: " Base-Mainnet ", vault: ` ${vault.toUpperCase()} ` }], [{ network: "base-mainnet", vault, freeBalance: 250_000_000n }])).toBe(250_000_000n);
    expect(freeOf(
      [{ network: "base-mainnet", vault }],
      [
        { network: " BASE-MAINNET ", vault: ` ${vault} `, freeBalance: 250_000_000n },
        { network: "base-mainnet", vault, freeBalance: 250_000_000n },
      ],
    )).toBe(250_000_000n);
  });
  it("still counts an ordinary vault as before", () => {
    expect(freeOf([{ network: "base-mainnet", vault }], [{ network: "base-mainnet", vault, freeBalance: 250_000_000n }])).toBe(250_000_000n);
    expect(freeOf([{ network: "base-mainnet", vault }], [{ network: "ethereum", vault, freeBalance: 250_000_000n }])).toBeUndefined();
    expect(freeOf([{ network: "base-mainnet", vault }], [{ network: "base-mainnet", vault: "0x1111111111111111111111111111111111111111", freeBalance: 250_000_000n }])).toBeUndefined();
    expect(freeOf([{ network: "base-mainnet", vault }], [{ network: "base-mainnet", vault, freeBalance: null }])).toBeUndefined();
    expect(freeOf([{ network: "base-mainnet", vault }], undefined)).toBeUndefined();
  });
});
