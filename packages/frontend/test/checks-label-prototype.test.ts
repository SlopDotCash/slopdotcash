// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("check labels for unknown names", () => {
  it("does not read inherited object members as labels", () => {
    expect(phaseLabel("toString")).toBe("toString");
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(deadlineLabel("toString")).toBeUndefined();
    expect(noticeText("constructor")).toBeUndefined();
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
  });
});
