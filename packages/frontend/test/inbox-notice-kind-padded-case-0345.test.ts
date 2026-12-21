// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

describe("inbox notice recording spelling", () => {
  it("reads a padded notice the same as an ordinary one", () => {
    expect(noticePresentation({ kind: " Payment_Paid ", eventKey: " award:1 ", subject: "Project", actionPath: "/payouts", pointsDisputeReceipt: false } as never)).toEqual({ sender: "Project", title: "Payment paid", action: "Open payouts" });
    expect(reviewReminder({ kind: " Project_Revision ", eventKey: " security-queue:1 " } as never)).toBe(true);
    expect(caseRevision({ kind: " SECURITY_CASE ", eventKey: " security-case:abc:3 " } as never)).toBe("3");
    expect(emailDeliveryLabel(" Delivered " as never)).toBe("Email: delivered");
  });

  it("still reads an ordinary notice and keeps an unknown delivery word as itself", () => {
    expect(emailDeliveryLabel("queued")).toBe("Email: queued");
    expect(emailDeliveryLabel(" Carrier-Pigeon " as never)).toBe("Carrier-Pigeon");
    expect(reviewReminder({ kind: "project_revision", eventKey: "other:1" } as never)).toBe(false);
  });
});
