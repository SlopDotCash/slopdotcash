import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (sha256: string, path: string) => ({
  artifacts: [{ sha256, path, type: "log", state: "retained", analysis: "clean" }],
  findings: [], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its artifact digest and path", () => {
  expect(Result.isSuccess(decode(result("abc123", "evidence/log.txt")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded artifact digest or path", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "evidence/log.txt")))).toBe(false);
    expect(Result.isSuccess(decode(result("abc123", value)))).toBe(false);
  }
});
