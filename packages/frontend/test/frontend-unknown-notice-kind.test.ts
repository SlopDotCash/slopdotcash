import { describe, expect, it } from "vitest";
import { emailDeliveryLabel, noticePresentation } from "../src/projections/notices.ts";
describe("unknown notice kind", () => {
  it("an unknown notice kind still presents", () => {
    const notice = { kind: "future_kind", eventKey: "future:1", subject: "Project", actionPath: "/projects/x", pointsDisputeReceipt: false } as never;
    expect(noticePresentation(notice)).toEqual({ sender: "Project", title: "Notice", action: "Open project" });
    expect(emailDeliveryLabel("future" as never)).toBe("Email: uncertain");
    expect(emailDeliveryLabel("sent")).toBe("Email: sent");
  });
});
