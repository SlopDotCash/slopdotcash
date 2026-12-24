import { describe, expect, it } from "vitest";
import { caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

const notice = (kind: string) => ({ kind: kind as never, eventKey: "", subject: "Proj", actionPath: "/projects/proj", pointsDisputeReceipt: false as never });

describe("inbox notice kinds with hyphens or capitals", () => {
  it("still reads as the notice it names", () => {
    expect(noticePresentation(notice("payment-paid"))).toEqual({ sender: "Proj", title: "Payment paid", action: "Open payouts" });
    expect(noticePresentation(notice("APPLICATION_APPROVED"))).toEqual({ sender: "Proj", title: "Added to Slop", action: "Open project" });
    expect(noticePresentation(notice("payment_paid"))).toEqual({ sender: "Proj", title: "Payment paid", action: "Open payouts" });
    expect(noticePresentation(notice("brand_new_kind"))).toEqual({ sender: "Proj", title: "Update", action: "Open project" });
    expect(reviewReminder({ kind: "Project-Revision" as never, eventKey: "security-queue:1" })).toBe(true);
    expect(caseRevision({ kind: "Security-Case" as never, eventKey: "security-case:abc:42" })).toBe("42");
    expect(emailDeliveryLabel("Delivered" as never)).toBe("Email: delivered");
    expect(emailDeliveryLabel("queued")).toBe("Email: queued");
  });
});
