import { describe, expect, it } from "vitest";
import { caseTitle, reportReference } from "../src/screens/security/program/summary.ts";

describe("security case title", () => {
  it("falls back when the recorded identifiers are blank", () => {
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "  " } })).toBe("Case 12345678");
    expect(caseTitle({ id: " ", advisory: null })).toBe("Case");
    expect(caseTitle({ id: "x", advisory: { ghsa: " GHSA-abcd " } })).toBe("GHSA-abcd");
  });

  it("has no reference when no identifier is usable", () => {
    expect(reportReference({ caseId: " ", advisory: { ghsa: " " } } as never, undefined)).toBeNull();
    expect(reportReference({ caseId: " case-87654321 ", advisory: null } as never, undefined)).toBe("Case 87654321");
  });
});
