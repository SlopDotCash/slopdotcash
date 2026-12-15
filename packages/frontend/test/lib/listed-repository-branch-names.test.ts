import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ListedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ListedRepository);
const bad = ["", " ", " named", "named "];

it("reads a listed repository naming its integration branch and counts-from, or neither", () => {
  expect(Result.isSuccess(decode({ id: "repo-1", integrationBranch: "develop", countsFrom: "2026-12" }))).toBe(true);
  expect(Result.isSuccess(decode({ id: "repo-1" }))).toBe(true);
});
it("refuses a listed repository naming no branch or counts-from, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode({ id: "repo-1", integrationBranch: value }))).toBe(false);
    expect(Result.isSuccess(decode({ id: "repo-1", countsFrom: value }))).toBe(false);
  }
});
