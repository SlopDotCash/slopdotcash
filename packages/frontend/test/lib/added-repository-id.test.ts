// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { displayName: "owner/repo", githubUrl: "https://github.com/owner/repo", description: "A repository description", integrationBranch: "main", githubId: "123", nodeId: "R_kgDOAbc123" };
const withId = (id: string) => ({ ...base, id });

it("reads an added repository whose id is an owner/name path", () => {
  for (const id of ["owner/repo", "a".repeat(100) + "/" + "b".repeat(100)]) expect(Result.isSuccess(decode(withId(id)))).toBe(true);
});

it("refuses an added repository whose id is not an owner/name path", () => {
  for (const id of ["", "noslash", "../repo", "owner/..", "owner/repo/extra", "a".repeat(101) + "/" + "b".repeat(101)]) expect(Result.isSuccess(decode(withId(id)))).toBe(false);
});
