// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check text", () => {
  it("labels a known phase and falls back for an unknown one", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("SomeNewPhase")).toBe("SomeNewPhase");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(deadlineLabel("SomeNewPhase")).toBeUndefined();
    expect(noticeText("CheckAssigned")).toBe("The checker's wallet is assigned on chain. Their delivery window has started.");
    expect(noticeText("SomeNewNotice")).toBeUndefined();
  });

  it("does not resolve an unknown phase or notice through Object.prototype", () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
