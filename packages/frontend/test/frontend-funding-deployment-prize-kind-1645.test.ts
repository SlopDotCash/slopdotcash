// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { describe, expect, it } from "vitest";
import type { Period } from "@repo/settlement/kernels/calendar";
import { type FundingProject, deploymentsOf, monthlyCapAt } from "../src/screens/funding/vault/project.schema.ts";

const project: FundingProject = {
  id: "foo",
  slug: "foo",
  reward: { kind: "monthly-pool", monthlyCapMinor: " 100 ", cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: " 500 " }] },
  escrow: {
    deployments: [
      { network: "base-mainnet", vault: "0xprize", asset: "0xasset", owner: "0xowner", kind: " Prize " },
      { network: "base-mainnet", vault: "0xmonthly", asset: "0xasset", owner: "0xowner", kind: "monthly" },
    ],
  },
};

describe("funding deployments", () => {
  it("a prize deployment in another case or padded is not a monthly vault", () => {
    expect(deploymentsOf(project).map((deployment) => deployment.vault)).toEqual(["0xmonthly"]);
  });

  it("a padded cycle cap still caps its month", () => {
    expect(monthlyCapAt(project, 202612 as Period)).toBe(500n);
    expect(monthlyCapAt(project, 202701 as Period)).toBe(100n);
  });
});
