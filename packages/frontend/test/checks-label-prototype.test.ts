// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("shows known phases and notices by their labels", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("Released")).toBe("Paid");
    expect(deadlineLabel("Claimed")).toBe("Assignment due by");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });

  it("treats an unknown name as unknown, even one inherited from Object.prototype", () => {
    for (const name of ["toString", "constructor", "hasOwnProperty", "__proto__", "Someday"]) {
      expect(phaseLabel(name)).toBe(name);
      expect(deadlineLabel(name)).toBeUndefined();
      expect(noticeText(name)).toBeUndefined();
    }
  });
});
