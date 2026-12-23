// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";
type Project = Parameters<typeof paymentsOn>[0];
const projectOf = (kind: string): Project => ({ reward: { kind }, escrow: { deployments: [{ network: "base-sepolia" }] } }) as unknown as Project;
const networkPays = (network: string): boolean => network === "base-sepolia";
describe("vault state kind recording spelling", () => {
  it("names a padded external prize share the same as an ordinary one", () => {
    expect(paymentsOn(projectOf(" External_Prize_Share "), networkPays)).toBe(false);
    expect(vaultStateLabel(projectOf("EXTERNAL PRIZE SHARE"), networkPays)).toBe("Not applicable");
  });
  it("still names an ordinary kind as before", () => {
    expect(paymentsOn(projectOf("external-prize-share"), networkPays)).toBe(false);
    expect(vaultStateLabel(projectOf("external-prize-share"), networkPays)).toBe("Not applicable");
    expect(paymentsOn(projectOf("monthly-pool"), networkPays)).toBe(true);
    expect(vaultStateLabel(projectOf("monthly-pool"), networkPays)).toBe("Live");
  });
});
