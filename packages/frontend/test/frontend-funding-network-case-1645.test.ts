// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import type { ListedProject } from "../src/screens/home/listing.ts";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";

const project = {
  reward: { kind: "monthly-pool" },
  escrow: { deployments: [{ network: " Base-Mainnet " }] },
} as unknown as ListedProject;
const pays = (network: string) => network === "base-mainnet";

describe("public funding status", () => {
  it("a deployment network in another case or padded still reads as paying", () => {
    expect(paymentsOn(project, pays)).toBe(true);
    expect(vaultStateLabel(project, pays)).toBe("Live");
    expect(paymentsOn(project, () => false)).toBe(false);
  });
});
