import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (type: string, state: string) => ({
  artifacts: [{ sha256: "abc123", path: "evidence/log.txt", type, state, analysis: "clean" }],
  findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its artifact type and state", () => {
  expect(Result.isSuccess(decode(result("log", "retained")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded artifact type or state", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "retained")))).toBe(false);
    expect(Result.isSuccess(decode(result("log", value)))).toBe(false);
  }
});
