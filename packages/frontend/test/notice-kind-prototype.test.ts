// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";

describe("a notice kind or delivery word the tables do not name", () => {
  it("presents as a plain notice, not as an inherited member", () => {
    const notice = { kind: "toString" as never, eventKey: "x", subject: "Project", actionPath: "/inbox" };
    expect(noticePresentation(notice)).toEqual({ sender: "Project", title: "Notice", action: "Open Inbox" });
  });

  it("labels the delivery word itself", () => {
    expect(emailDeliveryLabel("toString" as never)).toBe("Email: toString");
    expect(emailDeliveryLabel("queued")).toBe("Email: queued");
  });
});
