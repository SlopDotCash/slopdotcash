// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"
import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";
const notice = (kind: string, subject = "Acme") =>
  ({ kind, eventKey: "event:1", subject, actionPath: "/projects/acme", pointsDisputeReceipt: null }) as never;
describe("notice kind recorded padded", () => {
  it("still reads as its presentation", () => {
    expect(noticePresentation(notice(" Payment_Paid "))).toEqual({ sender: "Acme", title: "Payment paid", action: "Open payouts" });
    expect(noticePresentation(notice("WALLET_CHANGED", "Base"))).toEqual({ sender: "Wallets", title: "Base wallet added", action: "Review wallets" });
    expect(noticePresentation(notice("\tsecurity_case\n", "case-abcd1234"))).toEqual({ sender: "Security", title: "Case abcd1234 updated", action: "Open security cases" });
    expect(noticePresentation(notice("payment_paid"))).toEqual({ sender: "Acme", title: "Payment paid", action: "Open payouts" });
  });
  it("still reads another kind as its own presentation", () => {
    expect(noticePresentation(notice(" Application_Rejected "))).toEqual({ sender: "Acme", title: "Not added", action: "Add a project" });
    expect(noticePresentation(notice(" payout_held "))).toEqual({ sender: "Acme", title: "Payout held", action: "Open payouts" });
  });
});
