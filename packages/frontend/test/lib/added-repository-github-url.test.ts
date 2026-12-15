// spec/backend/projects.md, appended repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", displayName: "owner/repo", description: "A repository description", integrationBranch: "main", githubId: "123", nodeId: "R_kgDOAbc123" };
const withUrl = (githubUrl: string) => ({ ...base, githubUrl });

it("reads an added repository whose GitHub URL names an owner/name path", () => {
  for (const githubUrl of ["https://github.com/owner/repo", "https://github.com/" + "a".repeat(100) + "/" + "b".repeat(100)]) expect(Result.isSuccess(decode(withUrl(githubUrl)))).toBe(true);
});

it("refuses an added repository whose GitHub URL is not that exact form", () => {
  for (const githubUrl of ["", "owner/repo", "http://github.com/owner/repo", "https://example.com/owner/repo", "https://github.com/owner/repo/extra", "https://github.com/../repo", "https://github.com/" + "a".repeat(101) + "/" + "b".repeat(101)]) expect(Result.isSuccess(decode(withUrl(githubUrl)))).toBe(false);
});
