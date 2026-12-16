// spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const pays = () => true;

describe("paying vault free balance", () => {
  it("keys a vault spelled 0X like the 0x spelling", () => {
    const vault = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: `0X${vault.slice(2).toUpperCase()}` }],
        [{ network: "base-mainnet", vault, freeBalance: 5n }],
        pays,
      ),
    ).toBe(5n);
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault }],
        [{ network: "base-mainnet", vault: `0X${vault.slice(2).toUpperCase()}`, freeBalance: 7n }],
        pays,
      ),
    ).toBe(7n);
  });

  it("counts one vault named in both spellings once", () => {
    expect(
      payingVaultFreeMinor(
        [{ network: "base-mainnet", vault: "0XABC" }],
        [
          { network: "base-mainnet", vault: "0xabc", freeBalance: 5n },
          { network: "base-mainnet", vault: "0XABC", freeBalance: 5n },
        ],
        pays,
      ),
    ).toBe(5n);
  });
});
