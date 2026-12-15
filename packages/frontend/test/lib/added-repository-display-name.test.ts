// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", githubUrl: "https://github.com/owner/repo", description: "A repository description", integrationBranch: "main", githubId: "123", nodeId: "R_kgDOAbc123" };
const withDisplayName = (displayName: string) => ({ ...base, displayName });

it("reads an added repository whose display name is an owner/name path", () => {
  for (const displayName of ["owner/repo", "a".repeat(100) + "/" + "b".repeat(100)]) expect(Result.isSuccess(decode(withDisplayName(displayName)))).toBe(true);
});

it("refuses an added repository whose display name is not an owner/name path", () => {
  for (const displayName of ["", "noslash", "../repo", "owner/..", "owner/repo/extra", "a".repeat(101) + "/" + "b".repeat(101)]) expect(Result.isSuccess(decode(withDisplayName(displayName)))).toBe(false);
});
