// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";

describe("inbox notice presentation", () => {
  it("falls back instead of resolving an unknown kind through Object.prototype", () => {
    const notice = { eventKey: "k", subject: "Acme", actionPath: "/inbox" };
    expect(noticePresentation({ ...notice, kind: "toString" as never })).toEqual({ sender: "Acme", title: "Update", action: "Open Inbox" });
    expect(noticePresentation({ ...notice, kind: "__proto__" as never })).toEqual({ sender: "Acme", title: "Update", action: "Open Inbox" });
    expect(emailDeliveryLabel("toString" as never)).toBe("Email: unknown");
    expect(emailDeliveryLabel("failed")).toBe("Email: failed");
  });
});
