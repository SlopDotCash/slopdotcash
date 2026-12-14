// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "owner/repo", displayName: "Repo", githubUrl: "https://github.com/owner/repo", description: "D", integrationBranch: "main", nodeId: "R_kgDOabc" };
const entryOf = (githubId: unknown) => ({ ...base, githubId });

it("reads an added repository whose github id is a numeric GitHub id", () => {
  for (const v of ["1", "123456789", "9".repeat(20)]) expect(Result.isSuccess(decode(entryOf(v)))).toBe(true);
});

it("refuses an added repository whose github id is not a numeric GitHub id", () => {
  for (const v of ["", "0", "01", "-1", "1.5", "abc", "9".repeat(21)]) expect(Result.isSuccess(decode(entryOf(v)))).toBe(false);
});
