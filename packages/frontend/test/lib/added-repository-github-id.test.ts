// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const base = { id: "a/b", displayName: "B", githubUrl: "https://github.com/a/b", description: "Repository b", integrationBranch: "develop", nodeId: "R_1" };

it("reads an added repository whose github id is a numeric GitHub id", () => {
  for (const v of ["1", "42", "12345678901234567890"]) expect(Result.isSuccess(decode({ ...base, githubId: v }))).toBe(true);
});
it("refuses an added repository whose github id is not a numeric GitHub id", () => {
  for (const v of ["", "0", "01", "-1", "1.0", " 1", "1 ", "abc", "1e3", "123456789012345678901"]) expect(Result.isSuccess(decode({ ...base, githubId: v }))).toBe(false);
});
