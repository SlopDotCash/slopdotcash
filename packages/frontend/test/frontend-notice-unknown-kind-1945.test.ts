// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";

const notice = (kind: string, subject: string) =>
  ({ kind, eventKey: "event:1", subject, actionPath: "/projects/demo", pointsDisputeReceipt: false }) as never;

describe("notice presentation", () => {
  it("renders an unknown or prototype kind as a plain notice instead of throwing", () => {
    expect(noticePresentation(notice("future_kind", "Demo"))).toEqual({ sender: "Demo", title: "Notice", action: "Open project" });
    expect(noticePresentation(notice("toString", "  "))).toEqual({ sender: "Slop", title: "Notice", action: "Open project" });
  });

  it("does not blank the sender or title for a blank subject", () => {
    expect(noticePresentation(notice("wallet_changed", "   ")).title).toBe("Wallet added");
    expect(noticePresentation(notice("security_case", " ")).title).toBe("Case updated");
    expect(noticePresentation(notice("payment_paid", " Demo "))).toEqual({ sender: "Demo", title: "Payment paid", action: "Open payouts" });
  });

  it("reads an unknown delivery as uncertain", () => {
    expect(emailDeliveryLabel("toString" as never)).toBe("Email: uncertain");
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });
});
