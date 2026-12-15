import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const project = (overrides: Record<string, unknown>) => ({
  id: "project-1",
  slug: "acme-vault",
  name: "Acme Vault",
  description: "A vault for acme assets",
  status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC" },
  ...overrides,
});
const bad = ["", " ", " named", "named "];


it("reads a project record naming its successor and escrow vault", () => {
  expect(Result.isSuccess(decode(project({
    participation: { state: "archived", successorProjectId: "project-2" },
    escrow: { deployments: [{ network: "base", vault: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }] },
  })))).toBe(true);
});

it("refuses a project record with an unnamed or padded successor or escrow vault", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(project({ participation: { state: "archived", successorProjectId: value } })))).toBe(false);
    expect(Result.isSuccess(decode(project({ escrow: { deployments: [{ network: "base", vault: value }] } })))).toBe(false);
  }
});
