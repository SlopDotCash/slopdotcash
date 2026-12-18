// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("names known phases and keeps an unknown phase as its own text", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("SomeNewPhase")).toBe("SomeNewPhase");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("CheckAssigned")).toContain("assigned on chain");
  });

  it("does not resolve an unknown label through Object.prototype", () => {
    for (const key of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
