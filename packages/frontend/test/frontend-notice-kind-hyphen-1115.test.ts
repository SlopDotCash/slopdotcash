import { describe, expect, it } from "vitest";
import { caseRevision, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

const notice = (kind: string, eventKey = "payment:1") =>
  ({ kind, eventKey, subject: "engine", actionPath: "/projects/engine", pointsDisputeReceipt: null }) as never;

describe("a notice kind recorded with hyphens", () => {
  it("still shows its presentation", () => {
    expect(noticePresentation(notice("payment-paid"))).toEqual({ sender: "engine", title: "Payment paid", action: "Open payouts" });
    expect(noticePresentation(notice("Payment Paid"))).toEqual(noticePresentation(notice("payment_paid")));
    expect(reviewReminder(notice("project-revision", "security-queue:engine"))).toBe(true);
    expect(reviewReminder(notice("project_revision", "security-queue:engine"))).toBe(true);
    expect(caseRevision(notice("security-case", "security-case:abc:3"))).toBe("3");
    expect(caseRevision(notice("security_case", "security-case:abc:3"))).toBe("3");
  });
  it("still leaves an unrelated kind alone", () => {
    expect(reviewReminder(notice("payment-paid", "security-queue:engine"))).toBe(false);
    expect(caseRevision(notice("payment-paid", "security-case:abc:3"))).toBeNull();
  });
});
