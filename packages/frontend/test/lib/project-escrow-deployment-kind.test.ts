// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const vault = "0x5e1f0000000000000000000000000000000000aa";
const recordOf = (kind: unknown) => ({
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "Slop",
  status: "active",
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "250000000", monthlyCapDisplay: "$250" },
  escrow: { deployments: [{ network: "base-mainnet", vault, ...(kind === undefined ? {} : { kind }) }] },
});

it("reads an ordinary deployment and leaves a prize deployment out", () => {
  expect(projectOf(recordOf(undefined))?.deployments).toEqual([{ network: "base-mainnet", vault }]);
  expect(projectOf(recordOf("prize"))?.deployments).toEqual([]);
});

it("refuses a project whose escrow deployment kind names no deployment kind", () => {
  for (const kind of ["Prize", "PRIZE", " prize", "prize ", "", "monthly", "escrow", "prize-vault"]) {
    expect(projectOf(recordOf(kind))).toBeUndefined();
  }
});
