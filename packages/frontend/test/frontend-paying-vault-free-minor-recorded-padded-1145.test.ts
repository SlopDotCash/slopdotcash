// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor, type Deployment, type FundingVault } from "../src/kernels/poolFunding.ts";
const freeOf = (deployments: Deployment[], vaults: Array<Record<string, unknown>>) =>
  payingVaultFreeMinor(
    deployments,
    vaults as unknown as FundingVault[],
    (network) => network === "base-mainnet",
  );
describe("paying vault recording spelling", () => {
  it("counts a padded vault the same as an ordinary one", () => {
    expect(
      freeOf([{ network: " Base_Mainnet ", vault: " 0XABC " }], [
        { network: "base-mainnet", vault: "0xabc", freeBalance: 5n },
      ]),
    ).toBe(5n);
    expect(
      freeOf([{ network: "base-mainnet", vault: "0xabc" }], [
        { network: " Base Mainnet ", vault: " 0xAbC ", freeBalance: 5n },
        { network: "base-mainnet", vault: "0xabc", freeBalance: 5n },
      ]),
    ).toBe(5n);
  });
  it("still counts an ordinary vault as before", () => {
    expect(
      freeOf([{ network: "base-mainnet", vault: "0xabc" }], [
        { network: "base-mainnet", vault: "0xabc", freeBalance: 5n },
      ]),
    ).toBe(5n);
    expect(
      freeOf([{ network: "solana-mainnet", vault: "abc" }], [
        { network: "solana-mainnet", vault: "abc", freeBalance: 5n },
      ]),
    ).toBeUndefined();
    expect(
      freeOf([{ network: "base-mainnet", vault: "0xabc" }], [
        { network: "base-mainnet", vault: "0xabc", freeBalance: null },
      ]),
    ).toBeUndefined();
    expect(freeOf([], [])).toBeUndefined();
  });
});
