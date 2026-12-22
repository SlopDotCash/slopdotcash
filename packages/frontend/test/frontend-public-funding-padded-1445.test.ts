// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";

const networkPays = (network: string) => network === "base-mainnet";
const project = (kind: string, networks: ReadonlyArray<string>) =>
  ({ reward: { kind }, escrow: { deployments: networks.map((network) => ({ network })) } }) as never;

describe("public funding recording spelling", () => {
  it("reads a padded project the same as an ordinary one", () => {
    expect(paymentsOn(project(" Monthly-Pool ", [" Base-Mainnet "]), networkPays)).toBe(true);
    expect(vaultStateLabel(project(" Monthly-Pool ", [" Base-Mainnet "]), networkPays)).toBe("Live");
    expect(paymentsOn(project(" External-Prize-Share ", ["base-mainnet"]), networkPays)).toBe(false);
    expect(vaultStateLabel(project(" External-Prize-Share ", ["base-mainnet"]), networkPays)).toBe("Not applicable");
    expect(vaultStateLabel(project("monthly-pool", ["solana-mainnet"]), networkPays)).toBe("Set up");
  });

  it("holds no vault for a blank deployment", () => {
    expect(paymentsOn(project("monthly-pool", ["   "]), networkPays)).toBe(false);
    expect(vaultStateLabel(project("monthly-pool", ["   "]), networkPays)).toBe("Not set up");
    expect(vaultStateLabel(project("monthly-pool", []), networkPays)).toBe("Not set up");
  });
});
