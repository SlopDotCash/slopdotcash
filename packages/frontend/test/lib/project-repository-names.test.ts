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


it("reads a project record whose repository names its id and aliases", () => {
  expect(Result.isSuccess(decode(project({ repositories: [{ id: "acme/vault", aliases: ["acme-vault"] }] })))).toBe(true);
  expect(Result.isSuccess(decode(project({ repositories: [{ id: "acme/vault" }] })))).toBe(true);
});

it("refuses a project record with an unnamed or padded repository id or alias", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(project({ repositories: [{ id: value }] })))).toBe(false);
    expect(Result.isSuccess(decode(project({ repositories: [{ id: "acme/vault", aliases: [value] }] })))).toBe(false);
  }
});
