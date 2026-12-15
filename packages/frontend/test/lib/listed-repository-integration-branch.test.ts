// spec/backend/projects.md, a current repository administrator moves the integration branch with a committed declaration
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ListedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ListedRepository);
const withBranch = (integrationBranch?: string) => ({ id: "owner/repo", githubUrl: "https://github.com/owner/repo", ...(integrationBranch === undefined ? {} : { integrationBranch }) });

it("reads a listed repository whose integration branch is within bounds or absent", () => {
  for (const entry of [withBranch(), withBranch("main"), withBranch("feat/x"), withBranch("a".repeat(255))]) expect(Result.isSuccess(decode(entry))).toBe(true);
});

it("refuses a listed repository whose integration branch is out of bounds", () => {
  for (const integrationBranch of ["", "a".repeat(256)]) expect(Result.isSuccess(decode(withBranch(integrationBranch)))).toBe(false);
});
