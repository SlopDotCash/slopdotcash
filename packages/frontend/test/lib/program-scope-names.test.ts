import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramScope } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramScope);
const scope = (includedAssets: Array<string>, excludedDependencies: Array<string>) => ({
  sourceRevisions: [], deployments: [], includedAssets, excludedDependencies,
  testingPermission: "allowed", severityRubric: "rubric", lossDefinition: "loss",
});
const bad = ["", " ", " named", "named "];

it("reads a program scope naming its included assets and excluded dependencies", () => {
  expect(Result.isSuccess(decode(scope(["USDC"], ["left-pad"])))).toBe(true);
  expect(Result.isSuccess(decode(scope([], [])))).toBe(true);
});
it("refuses a program scope with an unnamed or padded asset or dependency", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(scope([value], [])))).toBe(false);
    expect(Result.isSuccess(decode(scope([], [value])))).toBe(false);
  }
});
