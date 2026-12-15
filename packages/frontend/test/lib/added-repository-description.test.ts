// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", displayName: "owner/repo", githubUrl: "https://github.com/owner/repo", integrationBranch: "main", githubId: "123", nodeId: "R_kgDOAbc123" };
const withDescription = (description: string) => ({ ...base, description });

it("reads an added repository whose description is within bounds", () => {
  for (const description of ["", "A repository description", "a".repeat(500)]) expect(Result.isSuccess(decode(withDescription(description)))).toBe(true);
});

it("refuses an added repository whose description is overlong", () => {
  for (const description of ["a".repeat(501), "a".repeat(1000)]) expect(Result.isSuccess(decode(withDescription(description)))).toBe(false);
});
