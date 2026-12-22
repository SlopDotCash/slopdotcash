// spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"
import { describe, expect, it } from "vitest";
import { caseRevision, emailDeliveryLabel, noticePresentation, reviewReminder } from "../src/projections/notices.ts";

const notice = (padded: boolean) => ({
  kind: padded ? " Project_Revision " : "project_revision",
  eventKey: padded ? " security-queue:waiting " : "security-queue:waiting",
  subject: padded ? " Reports " : "Reports",
  actionPath: "/inbox",
  pointsDisputeReceipt: false,
});

describe("notice recording spelling", () => {
  it("presents a padded notice the same as an ordinary one", () => {
    expect(noticePresentation(notice(true) as never)).toEqual(noticePresentation(notice(false) as never));
    expect(noticePresentation(notice(false) as never).title).toBe("Reports are waiting");
    expect(reviewReminder(notice(true) as never)).toBe(true);
  });

  it("reads a padded case revision and delivery label", () => {
    expect(caseRevision({ kind: " Security_Case ", eventKey: " security-case:abc:7 " } as never)).toBe("7");
    expect(caseRevision({ kind: "project_revision", eventKey: "security-case:abc:7" } as never)).toBeNull();
    expect(emailDeliveryLabel(" Delivered " as never)).toBe("Email: delivered");
    expect(emailDeliveryLabel("queued")).toBe("Email: queued");
  });
});
