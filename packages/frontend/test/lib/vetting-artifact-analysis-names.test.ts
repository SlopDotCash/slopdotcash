import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (analysis: string) => ({
  artifacts: [{ sha256: "abc123", path: "evidence/log.txt", type: "log", state: "retained", analysis }],
  findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its artifact analysis", () => {
  expect(Result.isSuccess(decode(result("clean")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded artifact analysis", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value)))).toBe(false);
  }
});
