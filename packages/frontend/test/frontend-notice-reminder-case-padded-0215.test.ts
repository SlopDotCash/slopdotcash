// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
import { describe, expect, it } from "vitest";
import { caseRevision, reviewReminder } from "../src/projections/notices.ts";
describe("notice recorded padded", () => {
  it("still reads as a review reminder and a case revision", () => {
    expect(reviewReminder({ kind: " project_revision ", eventKey: " security-queue:reports " } as never)).toBe(true);
    expect(reviewReminder({ kind: "project_revision", eventKey: "security-queue:reports" })).toBe(true);
    expect(caseRevision({ kind: " security_case ", eventKey: " security-case:abc:3 " } as never)).toBe("3");
    expect(caseRevision({ kind: "security_case", eventKey: "security-case:abc:12" })).toBe("12");
  });
  it("still reads another kind, key or revision as neither", () => {
    expect(reviewReminder({ kind: " project_revision ", eventKey: " recruiting-intro:x " } as never)).toBe(false);
    expect(reviewReminder({ kind: " security_case ", eventKey: " security-queue:reports " } as never)).toBe(false);
    expect(caseRevision({ kind: " project_revision ", eventKey: " security-case:abc:3 " } as never)).toBeNull();
    expect(caseRevision({ kind: " security_case ", eventKey: " security-case:abc:x " } as never)).toBeNull();
    expect(caseRevision({ kind: " security_case ", eventKey: "   " } as never)).toBeNull();
  });
});
