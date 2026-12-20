// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("labels known phases, deadlines and notices and falls back for unknown ones", () => {
    for (const [phase, label] of [
      ["Requested", "Waiting for your deposit"],
      ["Open", "Open"],
      ["Claimed", "Claimed, waiting for assignment"],
      ["Assigned", "Assigned"],
      ["Delivered", "Delivered"],
      ["Disputed", "Disputed"],
      ["Released", "Paid"],
      ["Refunded", "Refunded"],
      ["Cancelled", "Revoked and refunded"],
    ] as const) {
      expect(phaseLabel(phase)).toBe(label);
    }
    expect(phaseLabel("SomeNewPhase")).toBe("SomeNewPhase");
    for (const [phase, label] of [
      ["Open", "Offer ends"],
      ["Claimed", "Assignment due by"],
      ["Assigned", "Delivery due by"],
      ["Delivered", "Dispute window ends"],
    ] as const) {
      expect(deadlineLabel(phase)).toBe(label);
    }
    expect(deadlineLabel("Released")).toBeUndefined();
    for (const [notice, text] of [
      ["DepositNotAdmitted", "A deposit that does not match this request was recorded. It did not open the request."],
      ["AssignmentNotMatched", "The wallet assigned on chain is not the claimer's wallet."],
      ["DeliveryNotMatched", "The delivery on chain does not match the checker's report."],
      ["ResolutionNotAsDecided", "The resolution on chain differs from the recorded decision. The moderators were told."],
      ["ClaimAwaitingAssignment", "A member claimed this check. Assign their wallet on chain before the assignment window ends."],
      ["CheckAssigned", "The checker's wallet is assigned on chain. Their delivery window has started."],
      ["DeliveryLanded", "The delivery is final on chain. The 72-hour dispute window has started."],
      ["DisputeOpened", "The requester disputed this check."],
      ["DisputeEscalated", "A moderator decides this dispute."],
      ["DisputeDecided", "This dispute is decided."],
      ["PayoutCredited", "The token refused a payout, so the contract credited it. The payee withdraws it from the wallet it was owed to."],
    ] as const) {
      expect(noticeText(notice)).toBe(text);
    }
    expect(noticeText("SomeNewNotice")).toBeUndefined();
  });

  it("does not resolve an unknown phase or notice through Object.prototype", () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "valueOf", "__proto__"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
