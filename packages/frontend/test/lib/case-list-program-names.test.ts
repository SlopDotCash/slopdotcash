import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { CaseList } from "../../src/screens/security/cases/case.schema.ts";

const decode = Schema.decodeUnknownResult(CaseList);
const list = (projectId: string) => ({
  viewer: { githubId: "123456", githubLogin: "kathrinaa-irene" },
  programs: [{ projectId, roles: ["triager"] }], cases: [],
});
const bad = ["", " ", " named", "named "];

it("reads a security case list whose program names its project", () => {
  expect(Result.isSuccess(decode(list("slop")))).toBe(true);
  expect(Result.isSuccess(decode({ viewer: { githubId: "1", githubLogin: "a" }, programs: [], cases: [] }))).toBe(true);
});
it("refuses a security case list program naming no project, or a padded one", () => {
  for (const value of bad) expect(Result.isSuccess(decode(list(value)))).toBe(false);
});
