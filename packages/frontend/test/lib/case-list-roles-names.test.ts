import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { CaseList } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(CaseList);
const caseList = (roles: Array<string>) => ({
  viewer: { githubId: "1", githubLogin: "reporter" },
  programs: [{ projectId: "slop", roles }],
  cases: [],
});
const bad = ["", " ", " named", "named "];

it("reads a security case list program naming its roles", () => {
  expect(Result.isSuccess(decode(caseList(["reporter"])))).toBe(true);
  expect(Result.isSuccess(decode(caseList([])))).toBe(true);
});
it("refuses a security case list program with an unnamed or padded role", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(caseList([value])))).toBe(false);
  }
});
