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

it("reads a project whose repository names its GitHub URL, or none", () => {
  expect(Result.isSuccess(decode(project({ repositories: [{ id: "repo-1", githubUrl: "https://github.com/acme/vault" }] })))).toBe(true);
  expect(Result.isSuccess(decode(project({ repositories: [{ id: "repo-1" }] })))).toBe(true);
});
it("refuses a repository naming no GitHub URL or a padded one", () => {
  for (const value of bad) expect(Result.isSuccess(decode(project({ repositories: [{ id: "repo-1", githubUrl: value }] })))).toBe(false);
});
