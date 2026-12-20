// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";

const project = (kind: string) =>
  ({ reward: { kind }, escrow: { deployments: [{ network: "base-mainnet" }] } }) as Parameters<typeof paymentsOn>[0];
const pays = () => true;

describe("vault reward kind recorded padded or in another case", () => {
  it("keeps its own state label", () => {
    expect(paymentsOn(project(" External-Prize-Share "), pays)).toBe(paymentsOn(project("external-prize-share"), pays));
    expect(vaultStateLabel(project(" EXTERNAL-PRIZE-SHARE "), pays)).toBe("Not applicable");
    expect(vaultStateLabel(project(" Monthly-Pool "), pays)).toBe(vaultStateLabel(project("monthly-pool"), pays));
  });
});
