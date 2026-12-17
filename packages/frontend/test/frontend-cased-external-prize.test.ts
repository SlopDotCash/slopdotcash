import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";
describe("cased external prize", () => {
  it("a cased external prize still pays no pool", () => {
    const prize = { reward: { kind: " External-Prize-Share " }, escrow: { deployments: [{ network: "base-mainnet" }] } } as never;
    expect(paymentsOn(prize, () => true)).toBe(false);
    expect(vaultStateLabel(prize, () => true)).toBe("Not applicable");
    const pool = { reward: { kind: "monthly-pool" }, escrow: { deployments: [{ network: "base-mainnet" }] } } as never;
    expect(paymentsOn(pool, () => true)).toBe(true);
    expect(vaultStateLabel(pool, () => true)).toBe("Live");
  });
});
