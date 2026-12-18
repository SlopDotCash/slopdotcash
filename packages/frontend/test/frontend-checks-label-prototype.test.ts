// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("reads known phases and notices", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Claimed")).toBe("Assignment due by");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });

  it("a prototype key is not a phase or notice", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(name)).toBe(name);
      expect(deadlineLabel(name)).toBeUndefined();
      expect(noticeText(name)).toBeUndefined();
    }
  });
});
