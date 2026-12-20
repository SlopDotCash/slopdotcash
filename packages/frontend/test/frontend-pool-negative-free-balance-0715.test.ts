import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const VAULT = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const OTHER = "0x0000000000000000000000000000000000000002";
const pays = () => true;
const deployment = (vault: string) => ({ network: "base-mainnet", vault });
const reading = (vault: string, freeBalance: bigint | null) => ({ network: "base-mainnet", vault, freeBalance });

describe("paying vault free balance", () => {
  it("does not count a negative free balance as free funds", () => {
    expect(payingVaultFreeMinor([deployment(VAULT)], [reading(VAULT, -500n)], pays)).toBeUndefined();
    expect(
      payingVaultFreeMinor([deployment(VAULT), deployment(OTHER)], [reading(VAULT, -500n), reading(OTHER, 700n)], pays),
    ).toBe(700n);
  });

  it("still counts a usable reading after a negative one for the same vault", () => {
    expect(payingVaultFreeMinor([deployment(VAULT)], [reading(VAULT, -500n), reading(VAULT, 700n)], pays)).toBe(700n);
    expect(payingVaultFreeMinor([deployment(VAULT)], [reading(VAULT, 0n)], pays)).toBe(0n);
  });
});
