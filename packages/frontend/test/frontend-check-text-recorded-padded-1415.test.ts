// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, usdc, utcTime, verdictLabel } from "../src/screens/checks/text.ts";
describe("human check text recording spelling", () => {
  it("labels a padded check the same as an ordinary one", () => {
    expect(kindLabel(" Change Review ")).toBe("Change review");
    expect(kindLabel("DEVICE_TEST")).toBe("Device test");
    expect(verdictLabel(" needs-changes ")).toBe("Needs changes");
    expect(phaseLabel(" Released ")).toBe("Paid");
    expect(phaseLabel("CANCELLED")).toBe("Revoked and refunded");
    expect(deadlineLabel(" claimed ")).toBe("Assignment due by");
    expect(noticeText(" payout-credited ")).toContain("credited it");
    expect(usdc(" 1500000 ")).toBe("1.5 USDC");
    expect(utcTime(" 2026-12-01T00:00:00Z ")).toBe(utcTime("2026-12-01T00:00:00Z"));
  });
  it("still labels an ordinary check as before", () => {
    expect(kindLabel("ChangeReview")).toBe("Change review");
    expect(verdictLabel("ReadyToSubmit")).toBe("Ready to submit");
    expect(phaseLabel("Released")).toBe("Paid");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("CheckAssigned")).toContain("assigned on chain");
    expect(usdc("1500000")).toBe("1.5 USDC");
    expect(usdc("soon")).toBe("soon");
    expect(kindLabel("Custom")).toBe("Custom");
    expect(deadlineLabel("Released")).toBeUndefined();
  });
});
