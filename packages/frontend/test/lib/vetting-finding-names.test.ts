import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (severity: string, category: string) => ({
  artifacts: [], findings: [{ severity, category, summary: "demo" }], confirmation: null,
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its finding severity and category", () => {
  expect(Result.isSuccess(decode(result("high", "injection")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded finding severity or category", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "injection")))).toBe(false);
    expect(Result.isSuccess(decode(result("high", value)))).toBe(false);
  }
});
