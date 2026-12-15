// spec/backend/projects.md, listed repository identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ListedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ListedRepository);
const withUrl = (githubUrl?: string) => ({ id: "owner/repo", ...(githubUrl === undefined ? {} : { githubUrl }) });

it("reads a listed repository whose GitHub URL names an owner/name path", () => {
  for (const githubUrl of [undefined, "https://github.com/owner/repo", "https://github.com/owner/repo/", "https://github.com/" + "a".repeat(100) + "/" + "b".repeat(100) + "/"]) expect(Result.isSuccess(decode(withUrl(githubUrl)))).toBe(true);
});

it("refuses a listed repository whose GitHub URL names no owner/name path", () => {
  for (const githubUrl of ["", "owner/repo", "http://github.com/owner/repo", "https://example.com/owner/repo", "https://github.com/owner/repo/extra", "https://github.com/../repo", "https://github.com/owner/..", "https://github.com/" + "a".repeat(101) + "/" + "b".repeat(101)]) expect(Result.isSuccess(decode(withUrl(githubUrl)))).toBe(false);
});
