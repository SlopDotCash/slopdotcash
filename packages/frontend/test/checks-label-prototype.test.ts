// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("spec/slopbot/humanChecks.md, \"A request fixes its kind, its written steps or question, and the named environment of a device test\" (src/screens/checks/text.ts)", () => {
  it("labels known phases, deadlines and notices and falls back for unknown ones", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("SomeNewPhase")).toBe("SomeNewPhase");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(deadlineLabel("Released")).toBeUndefined();
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
    expect(noticeText("SomeNewNotice")).toBeUndefined();
  });

  it("does not resolve an unknown phase or notice through Object.prototype", () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "__proto__", "__defineGetter__", "valueOf"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
