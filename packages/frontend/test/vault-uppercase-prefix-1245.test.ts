import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const deployment = [{ network: "base-mainnet", vault: "0xAbC0000000000000000000000000000000000001" }];

describe("payingVaultFreeMinor", () => {
  it("matches a vault read back with an uppercase 0X prefix", () => {
    const vaults = [{ network: "base-mainnet", vault: "0XaBc0000000000000000000000000000000000001", freeBalance: 42n }];
    expect(payingVaultFreeMinor(deployment, vaults as never, () => true)).toBe(42n);
  });

  it("still refuses a different vault", () => {
    const vaults = [{ network: "base-mainnet", vault: "0XaBc0000000000000000000000000000000000002", freeBalance: 42n }];
    expect(payingVaultFreeMinor(deployment, vaults as never, () => true)).toBeUndefined();
  });
});
