// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { caseRevision } from "../src/projections/notices.ts";

describe("security case revision", () => {
  it("reads the revision a security case notice names", () => {
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:12" })).toBe("12");
    expect(caseRevision({ kind: "payment_paid", eventKey: "security-case:case-1:12" })).toBeNull();
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:" })).toBeNull();
  });

  it("reads a zero-padded revision as the number it names", () => {
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:0007" })).toBe("7");
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:000" })).toBe("0");
  });
});
