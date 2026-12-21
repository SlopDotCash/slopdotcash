// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
import { describe, expect, it } from "vitest";
import { caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

const notice = (pad: boolean) =>
  ({
    kind: pad ? " Payout_Exception " : "payout_exception",
    eventKey: pad ? " Monthly-Cut:2026-12 " : "monthly-cut:2026-12",
    subject: "example",
    actionPath: "/projects/example",
    pointsDisputeReceipt: null,
  }) as never;

describe("notice recording spelling", () => {
  it("presents a padded notice the same as an ordinary one", () => {
    expect(noticePresentation(notice(true))).toEqual(noticePresentation(notice(false)));
    expect(noticePresentation(notice(false)).title).toBe("Owner cut your monthly amount");
  });

  it("still reads a case revision, a review reminder and a delivery word", () => {
    expect(caseRevision({ kind: " Security_Case ", eventKey: " Security-Case:Example:42 " } as never)).toBe("42");
    expect(reviewReminder({ kind: " Project_Revision ", eventKey: " Security-Queue:1 " } as never)).toBe(true);
    expect(emailDeliveryLabel(" Delivered " as never)).toBe("Email: delivered");
    expect(caseRevision({ kind: "security_case", eventKey: "other:42" } as never)).toBeNull();
  });
});
