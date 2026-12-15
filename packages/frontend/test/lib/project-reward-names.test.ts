import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const project = (reward: Record<string, unknown>) => ({
  id: "project-1",
  slug: "acme-vault",
  name: "Acme Vault",
  description: "A vault for acme assets",
  status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC", ...reward },
});

it("reads a project record whose reward names its chain and external opportunity when present", () => {
  expect(Result.isSuccess(decode(project({})))).toBe(true);
  expect(Result.isSuccess(decode(project({ chain: null })))).toBe(true);
  expect(
    Result.isSuccess(
      decode(project({ chain: "base", externalOpportunity: { name: "Acme Prize", advertisedAmountDisplay: "100 USDC" } })),
    ),
  ).toBe(true);
});

it("refuses a project record with an unnamed or padded reward chain or external opportunity", () => {
  for (const bad of ["", " ", " named", "named "]) {
    expect(Result.isSuccess(decode(project({ chain: bad })))).toBe(false);
    expect(Result.isSuccess(decode(project({ externalOpportunity: { name: bad } })))).toBe(false);
    expect(Result.isSuccess(decode(project({ externalOpportunity: { advertisedAmountDisplay: bad } })))).toBe(false);
  }
});
