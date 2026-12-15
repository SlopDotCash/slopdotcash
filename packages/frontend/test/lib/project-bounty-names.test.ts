import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const bounty = (overrides: Record<string, unknown>) => ({
  rewardMode: "separate",
  status: "open",
  eligibility: "critical-loss-of-funds",
  amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: "USDC" } },
  funding: { state: "pledged" },
  ...overrides,
});
const project = (securityBounty: Record<string, unknown>) => ({
  id: "project-1",
  slug: "acme-vault",
  name: "Acme Vault",
  description: "A vault for acme assets",
  status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC" },
  securityBounty,
});

it("reads a project record whose security bounty names its asset symbol and funding state", () => {
  expect(Result.isSuccess(decode(project(bounty({}))))).toBe(true);
});

it("refuses a project record with an unnamed or padded bounty asset symbol or funding state", () => {
  for (const bad of ["", " ", " named", "named "]) {
    expect(
      Result.isSuccess(decode(project(bounty({ amount: { decimals: 6, grossMinor: "1000000", asset: { kind: "stablecoin", symbol: bad } } })))),
    ).toBe(false);
    expect(Result.isSuccess(decode(project(bounty({ funding: { state: bad } }))))).toBe(false);
  }
});
