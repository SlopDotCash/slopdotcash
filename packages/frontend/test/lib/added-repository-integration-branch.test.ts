// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", displayName: "owner/repo", githubUrl: "https://github.com/owner/repo", description: "A repository description", githubId: "123", nodeId: "R_kgDOAbc123" };
const withBranch = (integrationBranch: string) => ({ ...base, integrationBranch });

it("reads an added repository whose integration branch is within bounds", () => {
  for (const integrationBranch of ["main", "feat/x", "a".repeat(255)]) expect(Result.isSuccess(decode(withBranch(integrationBranch)))).toBe(true);
});

it("refuses an added repository whose integration branch is out of bounds", () => {
  for (const integrationBranch of ["", "a".repeat(256)]) expect(Result.isSuccess(decode(withBranch(integrationBranch)))).toBe(false);
});
