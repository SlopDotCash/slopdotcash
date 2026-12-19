// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { describe, expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

const record = {
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Paid open source work.",
  status: "active",
  steward: { displayName: "Slop Labs", github: { profileUrl: "https://github.com/slopdotcash" } },
  links: { repository: "https://github.com/slopdotcash/slop" },
  repositories: [{ id: "slopdotcash/slop" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500" },
  escrow: {
    deployments: [
      { network: "base-mainnet", vault: "0xmonthly", kind: "monthly" },
      { network: "base-mainnet", vault: "0xprize", kind: " Prize " },
    ],
  },
};

describe("project deployments", () => {
  it("leaves a prize deployment recorded in another case out of the project vaults", () => {
    expect(projectOf(record)?.deployments).toEqual([{ network: "base-mainnet", vault: "0xmonthly" }]);
  });
});
