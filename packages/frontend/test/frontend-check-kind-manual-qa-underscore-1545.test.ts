import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, verdictLabel } from "../src/screens/checks/text.ts";

describe("a check recorded with underscores", () => {
  it("still labels its kind and verdict", () => {
    expect(kindLabel("manual_qa")).toBe("Manual QA");
    expect(kindLabel("Device Test")).toBe("Device test");
    expect(kindLabel("ManualQa")).toBe("Manual QA");
    expect(verdictLabel("needs_changes")).toBe("Needs changes");
    expect(verdictLabel("ready-to-submit")).toBe("Ready to submit");
    expect(kindLabel("something_else")).toBe("something_else");
  });
  it("still labels its phase, deadline and notice", () => {
    expect(phaseLabel("claimed")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("Cancelled")).toBe("Revoked and refunded");
    expect(deadlineLabel("delivered")).toBe("Dispute window ends");
    expect(noticeText("dispute_opened")).toBe("The requester disputed this check.");
    expect(noticeText("Dispute Opened")).toBe("The requester disputed this check.");
    expect(noticeText("something_else")).toBeUndefined();
  });
});
