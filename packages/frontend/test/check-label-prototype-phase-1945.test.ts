// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("does not resolve a phase or notice through Object.prototype", () => {
    expect(phaseLabel("toString")).toBe("toString");
    expect(phaseLabel("")).toBe("Unknown");
    expect(deadlineLabel("constructor")).toBeUndefined();
    expect(noticeText("hasOwnProperty")).toBeUndefined();
  });

  it("keeps the known labels", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DisputeOpened")).toContain("disputed");
  });
});
