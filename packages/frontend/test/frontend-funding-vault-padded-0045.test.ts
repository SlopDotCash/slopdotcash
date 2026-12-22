// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";

const pays = (network: string): boolean => network === "base-mainnet";
const project = (kind: string, network?: string) =>
  ({ reward: { kind }, escrow: network === undefined ? undefined : { deployments: [{ network }] } }) as never;

describe("funding vault recording spelling", () => {
  it("shows a padded funding vault the same as an ordinary one", () => {
    expect(paymentsOn(project(" Monthly-Pool ", " Base-Mainnet "), pays)).toBe(true);
    expect(vaultStateLabel(project(" Monthly-Pool ", " Base-Mainnet "), pays)).toBe("Live");
    expect(paymentsOn(project(" External-Prize-Share ", "base-mainnet"), pays)).toBe(false);
    expect(vaultStateLabel(project(" External-Prize-Share ", "base-mainnet"), pays)).toBe("Not applicable");
  });

  it("still shows an ordinary funding vault as before", () => {
    expect(vaultStateLabel(project("monthly-pool", "base-mainnet"), pays)).toBe("Live");
    expect(vaultStateLabel(project("monthly-pool"), pays)).toBe("Not set up");
    expect(vaultStateLabel(project("monthly-pool", "solana-mainnet"), pays)).toBe("Set up");
  });
});
