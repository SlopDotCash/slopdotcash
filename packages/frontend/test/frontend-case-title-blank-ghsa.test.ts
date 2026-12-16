// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { caseTitle } from "../src/screens/security/cases/labels.ts";
describe("case title blank ghsa", () => {
  it("a blank advisory id falls back to the case id", () => {
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "  " } } as never)).toBe("Case 12345678");
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "" } } as never)).toBe("Case 12345678");
  });
  it("a named advisory still titles the case", () => {
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "GHSA-abcd" } } as never)).toBe("GHSA-abcd");
  });
});
