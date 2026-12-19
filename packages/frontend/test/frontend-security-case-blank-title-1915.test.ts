// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import { caseTitle, ownerResponse } from "../src/screens/security/cases/labels.ts";

describe("security case title and owner response", () => {
  it("falls back to the case id when the advisory id is blank", () => {
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "   " } as never })).toBe("Case 12345678");
    expect(caseTitle({ id: "  ", advisory: null })).toBe("Case");
    expect(caseTitle({ id: "case-12345678", advisory: { ghsa: "GHSA-abcd" } as never })).toBe("GHSA-abcd");
    expect(caseTitle({ id: "case-12345678", advisory: null })).toBe("Case 12345678");
  });

  it("skips a blank response reason for the last readable one", () => {
    const record = {
      events: [
        { kind: "decide", reason: "Confirmed and paid." },
        { kind: "request-information", reason: "   " },
      ],
    } as never;
    expect(ownerResponse(record)).toBe("Confirmed and paid.");
    expect(ownerResponse({ events: [{ kind: "decide", reason: " " }] } as never)).toBeNull();
  });
});
