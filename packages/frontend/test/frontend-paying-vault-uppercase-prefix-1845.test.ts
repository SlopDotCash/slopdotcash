// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

it("counts a recorded vault whose address is written with an uppercase 0X prefix", () => {
  const deployments = [{ network: "base-mainnet", vault: "0XABCDEF0000000000000000000000000000000001" }];
  const vaults = [{ network: "base-mainnet", vault: "0xabcdef0000000000000000000000000000000001", freeBalance: 7n }];
  expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBe(7n);
  expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabcdef0000000000000000000000000000000001" }], [{ network: "base-mainnet", vault: "0XABCDEF0000000000000000000000000000000001", freeBalance: 9n }], () => true)).toBe(9n);
});
