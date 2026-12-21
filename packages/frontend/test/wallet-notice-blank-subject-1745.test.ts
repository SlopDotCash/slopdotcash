// spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"
import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const notice = (subject: string) =>
  noticePresentation({ kind: "wallet_changed", eventKey: "wallet:1", subject, actionPath: "/account", pointsDisputeReceipt: null } as never);

describe("wallet notice", () => {
  it("names the change when the subject is blank", () => {
    expect(notice("   ").title).toBe("Wallet added");
  });
  it("still names a recorded subject, without its padding", () => {
    expect(notice(" Base ").title).toBe("Base wallet added");
  });
});
