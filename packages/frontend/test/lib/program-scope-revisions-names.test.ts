import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramScope } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramScope);
const scope = (revision: Record<string, unknown>) => ({
  sourceRevisions: [revision], deployments: [], includedAssets: [], excludedDependencies: [],
  testingPermission: "allowed", severityRubric: "rubric", lossDefinition: "loss",
});
const good = { repository: "owner/repo", commit: "abc123" };
const bad = ["", " ", " named", "named "];

it("reads a program scope source revision naming its repository and commit", () => {
  expect(Result.isSuccess(decode(scope(good)))).toBe(true);
});
it("refuses a program scope source revision naming no repository or commit, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(scope({ ...good, repository: value })))).toBe(false);
    expect(Result.isSuccess(decode(scope({ ...good, commit: value })))).toBe(false);
  }
});
