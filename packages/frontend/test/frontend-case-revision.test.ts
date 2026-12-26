import { describe, expect, it } from "vitest";
import { caseRevision } from "../src/projections/notices.ts";

describe("security case revision", () => {
  it("reads a canonical positive revision", () => {
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:3" })).toBe("3");
  });

  it("names no revision for a zero or zero-padded revision", () => {
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:0" })).toBeNull();
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case-1:007" })).toBeNull();
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:case 1:3" })).toBeNull();
    expect(caseRevision({ kind: "project_ready", eventKey: "security-case:case-1:3" })).toBeNull();
  });
});
