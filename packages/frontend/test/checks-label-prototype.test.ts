// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human-check labels", () => {
  it("reads a phase or notice named like an Object.prototype member as unknown", () => {
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(phaseLabel("toString")).toBe("toString");
    expect(deadlineLabel("constructor")).toBeUndefined();
    expect(noticeText("hasOwnProperty")).toBeUndefined();
  });

  it("keeps the labels it names", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });
});
