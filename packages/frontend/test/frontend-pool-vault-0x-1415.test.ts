// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("paying vault free balance", () => {
  it("matches a deployment written with a capital 0X to the same vault read in lowercase", () => {
    const vault = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: "0XABCDEFABCDEFABCDEFABCDEFABCDEFABCDEFABCD" }],
        [{ network: "base-mainnet", vault, freeBalance: 7n }],
        () => true,
      ),
    ).toBe(7n);
  });

  it("still leaves an unrecorded vault out", () => {
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: "0x1111111111111111111111111111111111111111" }],
        [{ network: "base-mainnet", vault: "0x2222222222222222222222222222222222222222", freeBalance: 7n }],
        () => true,
      ),
    ).toBeUndefined();
  });
});
