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

const reward = (overrides: Record<string, unknown>) => ({ kind: "external-prize-share", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC", ...overrides });
it("reads a project whose external prize names its window, or none", () => {
  expect(Result.isSuccess(decode(project({ reward: reward({ rewardStartAt: "2026-12-01T00:00:00.000Z", externalOpportunity: { deadlineAt: "2027-01-01T00:00:00.000Z" } }) })))).toBe(true);
  expect(Result.isSuccess(decode(project({ reward: reward({}) })))).toBe(true);
});
it("refuses a reward start or deadline naming no instant or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(project({ reward: reward({ rewardStartAt: value }) })))).toBe(false);
    expect(Result.isSuccess(decode(project({ reward: reward({ externalOpportunity: { deadlineAt: value } }) })))).toBe(false);
  }
});
