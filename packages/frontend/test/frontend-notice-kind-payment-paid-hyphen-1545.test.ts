import { describe, expect, it } from "vitest";
import { caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

const notice = (kind: string, eventKey = "", actionPath = "/projects/x") =>
  ({ kind, eventKey, subject: "my-project", actionPath, pointsDisputeReceipt: false }) as never;

describe("a notice recorded with hyphens", () => {
  it("still presents its kind", () => {
    expect(noticePresentation(notice("payment-paid")).title).toBe("Payment paid");
    expect(noticePresentation(notice("Project Quarantined", "", "/admin"))).toEqual({
      sender: "my-project",
      title: "Quarantined",
      action: "Open admin",
    });
    expect(noticePresentation(notice("payment_paid")).title).toBe("Payment paid");
  });
  it("still reads its reminder, case and delivery label", () => {
    expect(reviewReminder(notice("project-revision", "security-queue:1"))).toBe(true);
    expect(reviewReminder(notice("project_revision", "security_queue:1"))).toBe(true);
    expect(caseRevision(notice("security-case", "security_case:abc:42"))).toBe("42");
    expect(emailDeliveryLabel("Delivered" as never)).toBe("Email: delivered");
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });
});
