import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AssessmentResult } from "../../src/screens/admin/vetting.ts";

const decode = Schema.decodeUnknownResult(AssessmentResult);
const result = (basis: string, rule: string) => ({
  artifacts: [], findings: [], confirmation: { basis, rule },
});
const bad = ["", " ", " named", "named "];

it("reads an assessment result naming its confirmation basis and rule", () => {
  expect(Result.isSuccess(decode(result("scan", "admission")))).toBe(true);
  expect(Result.isSuccess(decode({ artifacts: [], findings: [], confirmation: null }))).toBe(true);
});
it("refuses an assessment result with an unnamed or padded confirmation basis or rule", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(result(value, "admission")))).toBe(false);
    expect(Result.isSuccess(decode(result("scan", value)))).toBe(false);
  }
});
