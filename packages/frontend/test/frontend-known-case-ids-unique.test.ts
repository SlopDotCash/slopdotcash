// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { knownCaseIds } from "../src/screens/security/program/summary.ts";
const submission = (id: string, state: string, caseId: string | null) => ({ id, state, caseId }) as never;
describe("known case ids unique", () => {
  it("one case behind two submissions is known once", () => {
    expect(knownCaseIds([submission("1", "submitted", "c1"), submission("2", "submitted", "c1")], null)).toEqual(["c1"]);
  });
  it("distinct and focused cases still list", () => {
    const rows = [submission("1", "submitted", "c1"), submission("3", "abandoned", "c2")];
    expect(knownCaseIds(rows, null)).toEqual(["c1"]);
    expect(knownCaseIds(rows, "3")).toEqual(["c1", "c2"]);
  });
});
