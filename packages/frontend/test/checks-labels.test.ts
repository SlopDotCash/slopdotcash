// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("names a known phase, deadline and notice", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("CheckAssigned")).toBe("The checker's wallet is assigned on chain. Their delivery window has started.");
  });

  it("does not resolve an unknown label through Object.prototype", () => {
    expect(phaseLabel("toString")).toBe("toString");
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(deadlineLabel("toString")).toBeUndefined();
    expect(noticeText("hasOwnProperty")).toBeUndefined();
  });
});
