// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const VAULT = "0xabc0000000000000000000000000000000000001";
const read = [{ network: "base-mainnet", vault: VAULT, freeBalance: 600_000_000n }];
const pays = () => true;

describe("a padded recorded vault still matches the vault that was read", () => {
  it("trims the recorded vault address before keying it", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: ` ${VAULT.toUpperCase().replace("0X", "0x")} ` }], read, pays)).toBe(600_000_000n);
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: `\t${VAULT}\n` }], read, pays)).toBe(600_000_000n);
  });

  it("trims the recorded network before keying it", () => {
    expect(payingVaultFreeMinor([{ network: " base-mainnet ", vault: VAULT }], read, pays)).toBe(600_000_000n);
  });

  it("still refuses a different vault", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: " 0xdef0000000000000000000000000000000000002 " }], read, pays)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "   " }], read, pays)).toBeUndefined();
  });
});
