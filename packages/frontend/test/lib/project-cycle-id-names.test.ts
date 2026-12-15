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

it("reads a project whose cycle cap names its cycle", () => {
  expect(Result.isSuccess(decode(project({ reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "500000" }] } })))).toBe(true);
});
it("refuses a project whose cycle cap names no cycle or a padded one", () => {
  for (const value of bad) expect(Result.isSuccess(decode(project({ reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC", cycleCaps: [{ cycleId: value, monthlyCapMinor: "500000" }] } })))).toBe(false);
});
