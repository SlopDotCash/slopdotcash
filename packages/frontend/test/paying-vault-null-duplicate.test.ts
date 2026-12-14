import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const deployments = [{ network: "base", vault: "0xabc" }];
const pays = () => true;

describe("payingVaultFreeMinor", () => {
  it("does not let an unread duplicate shadow the same vault's read balance", () => {
    expect(
      payingVaultFreeMinor(
        deployments,
        [
          { network: "base", vault: "0xabc", freeBalance: null },
          { network: "base", vault: "0xabc", freeBalance: 5n },
        ],
        pays,
      ),
    ).toBe(5n);
  });

  it("still counts a duplicated vault once, and an unread vault as unknown", () => {
    expect(
      payingVaultFreeMinor(
        deployments,
        [
          { network: "base", vault: "0xabc", freeBalance: 5n },
          { network: "base", vault: "0xabc", freeBalance: 5n },
        ],
        pays,
      ),
    ).toBe(5n);
    expect(
      payingVaultFreeMinor(deployments, [{ network: "base", vault: "0xabc", freeBalance: null }], pays),
    ).toBeUndefined();
  });
});
