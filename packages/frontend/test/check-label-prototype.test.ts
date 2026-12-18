// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("check labels for unknown names", () => {
  it("an inherited Object name is not a phase, deadline or notice label", () => {
    expect(phaseLabel("toString")).toBe("toString");
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(deadlineLabel("constructor")).toBeUndefined();
    expect(noticeText("hasOwnProperty")).toBeUndefined();
  });

  it("known names keep their labels", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });
});
