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

it("reads a project record naming its slug, name and description", () => {
  expect(Result.isSuccess(decode(project({})))).toBe(true);
});

it("refuses a project record with an unnamed or padded slug, name or description", () => {
  for (const field of ["slug", "name", "description"]) {
    for (const bad of ["", " ", " named", "named "]) {
      expect(Result.isSuccess(decode(project({ [field]: bad })))).toBe(false);
    }
  }
});
