// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";

describe("inbox notices", () => {
  it("shows a generic notice for a kind this build does not know", () => {
    const notice = { kind: "unknown", eventKey: "x", subject: "Project", actionPath: "/x", pointsDisputeReceipt: null } as never;
    expect(noticePresentation(notice)).toEqual({ sender: "Project", title: "Notice", action: "Open Inbox" });
    expect(emailDeliveryLabel("unknown" as never)).toBe("Email: unknown");
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });
});
