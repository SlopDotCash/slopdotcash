// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("names known phases and notices and keeps an unknown phase as its own text", () => {
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
    expect(phaseLabel("SomethingNew")).toBe("SomethingNew");
    expect(deadlineLabel("SomethingNew")).toBeUndefined();
    expect(noticeText("SomethingNew")).toBeUndefined();
  });

  it("does not resolve an unknown phase or notice through Object.prototype", () => {
    for (const key of ["toString", "constructor", "hasOwnProperty", "__proto__", "valueOf"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
