// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("labels known phases and notices and falls back for unknown ones", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("SomeNewPhase")).toBe("SomeNewPhase");
    expect(deadlineLabel("Assigned")).toBe("Delivery due by");
    expect(deadlineLabel("Released")).toBeUndefined();
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
    expect(noticeText("SomeNewNotice")).toBeUndefined();
  });

  it("does not resolve an unknown phase or notice through Object.prototype", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(name)).toBe(name);
      expect(deadlineLabel(name)).toBeUndefined();
      expect(noticeText(name)).toBeUndefined();
    }
  });
});
