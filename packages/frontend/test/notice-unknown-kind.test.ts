// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const notice = (kind: string, subject = "some-project", actionPath = "/projects/some-project") =>
  ({ kind, eventKey: "event:1", subject, actionPath, pointsDisputeReceipt: false }) as never;

describe("inbox notice presentation", () => {
  it("presents a known kind as before", () => {
    expect(noticePresentation(notice("payment_paid"))).toEqual({ sender: "some-project", title: "Payment paid", action: "Open payouts" });
  });

  it("still presents an unknown kind instead of throwing or resolving through Object.prototype", () => {
    for (const kind of ["some_new_kind", "toString", "constructor", "__proto__", ""]) {
      expect(noticePresentation(notice(kind))).toEqual({ sender: "some-project", title: "Notice", action: "Open Inbox" });
    }
    expect(noticePresentation(notice("some_new_kind", "  ", "/admin"))).toEqual({ sender: "Slop", title: "Notice", action: "Open admin" });
  });
});
