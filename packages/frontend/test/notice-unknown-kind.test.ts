// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";

const notice = (kind: string) => ({ kind, eventKey: "k", subject: "acme/widgets", actionPath: "/projects/acme", pointsDisputeReceipt: false }) as never;

describe("inbox notice presentation", () => {
  it("presents known kinds and delivery states", () => {
    expect(noticePresentation(notice("project_ready"))).toEqual({ sender: "acme/widgets", title: "Open for contributions", action: "Open project" });
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });

  it("falls back instead of crashing or leaking Object.prototype for an unknown kind or delivery state", () => {
    for (const kind of ["something_new", "toString", "constructor", "hasOwnProperty", "__proto__", "valueOf"]) {
      expect(noticePresentation(notice(kind))).toEqual({ sender: "acme/widgets", title: "Notice", action: "Open Inbox" });
      expect(emailDeliveryLabel(kind as never)).toBe("Email: uncertain");
    }
  });
});
