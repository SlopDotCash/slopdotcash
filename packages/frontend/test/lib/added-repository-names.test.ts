import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AddedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(AddedRepository);
const good = {
  id: "owner/repo", displayName: "Repo", githubUrl: "https://github.com/owner/repo",
  description: "A repo", integrationBranch: "develop", githubId: "12345", nodeId: "R_kgDOexample",
};
const bad = ["", " ", " named", "named "];

it("reads an added repository naming its display name and GitHub identity", () => {
  expect(Result.isSuccess(decode(good))).toBe(true);
});
it("refuses an added repository naming no display name or GitHub identity, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode({ ...good, displayName: value }))).toBe(false);
    expect(Result.isSuccess(decode({ ...good, githubId: value }))).toBe(false);
    expect(Result.isSuccess(decode({ ...good, nodeId: value }))).toBe(false);
  }
});
