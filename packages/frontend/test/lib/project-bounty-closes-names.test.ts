import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const project = (overrides: Record<string, unknown>) => ({
  id: "project-1", slug: "acme-vault", name: "Acme Vault",
  description: "A vault for acme assets", status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" }, repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC" },
  ...overrides,
});
const bad = ["", " ", " named", "named "];

const bounty = (closesAt: unknown) => ({ rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "funded" }, capacity: { closesAt } });
it("reads a project whose bounty names its close when present", () => {
  expect(Result.isSuccess(decode(project({ securityBounty: bounty("2027-01-01T00:00:00.000Z") })))).toBe(true);
  expect(Result.isSuccess(decode(project({ securityBounty: bounty(null) })))).toBe(true);
});
it("refuses a project whose bounty close names nothing or is padded", () => {
  for (const value of bad) expect(Result.isSuccess(decode(project({ securityBounty: bounty(value) })))).toBe(false);
});
