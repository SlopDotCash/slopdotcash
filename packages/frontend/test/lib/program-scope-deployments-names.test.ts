import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramScope } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramScope);
const scope = (deployment: Record<string, unknown>) => ({
  sourceRevisions: [], deployments: [deployment], includedAssets: [], excludedDependencies: [],
  testingPermission: "allowed", severityRubric: "rubric", lossDefinition: "loss",
});
const good = { network: "base", address: "0xabc", codeIdentity: "sha256:abc" };
const bad = ["", " ", " named", "named "];

it("reads a program scope deployment naming its network, address and code identity", () => {
  expect(Result.isSuccess(decode(scope(good)))).toBe(true);
  expect(Result.isSuccess(decode(scope({ ...good, codeIdentity: null })))).toBe(true);
});
it("refuses a program scope deployment naming no network, address or code identity, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(scope({ ...good, network: value })))).toBe(false);
    expect(Result.isSuccess(decode(scope({ ...good, address: value })))).toBe(false);
    expect(Result.isSuccess(decode(scope({ ...good, codeIdentity: value })))).toBe(false);
  }
});
